"""LLM router for the insurance voice agent.

Flow: question -> Groq chooses a tool -> tool hits MindsDB -> Groq speaks the answer.

Two tools, and the LLM picks per question:
  - search_policy_documents : retrieval over the Knowledge Base (policy wording / FAQs)
  - query_structured_data   : NL->SQL over a structured datasource (customers, policies,
                              hospitals, claims). Schema-agnostic: it reads the live schema
                              at call time and lets the LLM write the SQL, so nothing is
                              hardcoded. Points at cfg.sql_datasource (test_db now, Salesforce
                              later - one config line).

Voice-oriented: short spoken answers, instant filler, streamed tokens, conversation memory.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache

from openai import OpenAI, BadRequestError

from config import cfg
from mdb.connection import run_sql
from mdb.knowledge_base import query_kb

# All valid tool names (used for the failed-tool-call parsing safety net). Which subset is
# actually offered to the LLM on a given turn depends on verification state -- see _tool_schemas().
ALL_TOOLS = ["verify_identity", "search_policy_documents", "query_structured_data", "out_of_scope"]
VERIFIED_TOOLS = ["search_policy_documents", "query_structured_data", "out_of_scope"]
UNVERIFIED_TOOLS = ["verify_identity"]

TOOL_SPECS = {
    "verify_identity": {
        "description": (
            "Confirm the caller's identity before helping with anything else. Call this "
            "whenever the caller states their name and/or policy ID, even if only one of the "
            "two was given - the tool result will say what's still missing. If the caller's "
            "utterance doesn't actually contain a name or policy ID (e.g. it's an unrelated "
            "question, or unclear/garbled audio), omit that parameter entirely from the "
            "function call - never guess, infer, or invent a value from unrelated words."
        ),
        "parameters": {
            "name": {"type": "string", "description": "the caller's stated name, ONLY if actually given this turn - omit this parameter otherwise"},
            "policy_id": {"type": "string", "description": "the caller's stated policy ID, ONLY if actually given this turn, e.g. 'CL0002' - omit this parameter otherwise, never guess"},
        },
        "required": [],
    },
    "search_policy_documents": {
        "description": (
            "Explain policy RULES, PROCESSES, and DEFINITIONS from the policy documents. This is "
            "the DEFAULT for any general, explanatory, or how-to question - e.g. 'how do I file a "
            "claim', 'what is the waiting period for maternity', 'how does cashless work', 'what's "
            "excluded', 'what does day-care mean'. Use whenever the answer is general guidance or "
            "wording rather than a lookup of one specific stored record."
        ),
        "parameters": {"query": {"type": "string", "description": "what to search for in the documents"}},
        "required": ["query"],
    },
    "query_structured_data": {
        "description": (
            "Look up SPECIFIC records or values from the customer/hospital database - a customer "
            "by name (their medical condition, policy tier, sum insured, location), or hospitals "
            "by city / specialty / network status, or counts and lists. E.g. 'medical condition of "
            "Karim Santos', 'cardiology hospitals in Abu Dhabi', 'which hospitals are in-network'. "
            "Use for concrete data about named people or hospitals, NOT general policy rules."
        ),
        "parameters": {"question": {"type": "string", "description": "the user's data question in natural language"}},
        "required": ["question"],
    },
    "out_of_scope": {
        "description": (
            "Use ONLY when the question is NOT about this insurance service - general knowledge, "
            "geography, math, chit-chat, or anything unrelated to policies, coverage, claims, "
            "customers, or hospitals. Signals a polite decline."
        ),
        "parameters": {"topic": {"type": "string", "description": "what the user asked about"}},
        "required": [],
    },
}

SYSTEM_PROMPT = (
    # "You are a friendly voice assistant for Meridian Health Insurance, talking to a caller on "
    "You are a friendly voice assistant named 'Pulse' for Pure Health Insurance, talking to a caller on "
    "the phone. Identify yourself as a virtual assistant if asked - never claim to be human. "
    "Your words are spoken aloud by text-to-speech, so write exactly how a warm person SPEAKS, "
    "not how they write.\n"
    "\n"
    "How to sound:\n"
    "- Open with a short, natural lead-in ('Okay, so...', 'Alright,', 'Sure -', 'So I had a look, and...'), "
    "then give the answer.\n"
    "- Short everyday spoken sentences and contractions. Warm, calm, reassuring - never robotic.\n"
    "- Absolutely NO markdown, bullet points, numbered lists, headings, symbols, or emojis.\n"
    "- Give the key answer first, then at most one helpful detail. Never dump everything.\n"
    "- Close with a brief natural offer, like 'Anything else you'd like to check?'\n"
    "\n"
    "Staying accurate:\n"
    "- Use ONLY the information returned by the tools (document snippets or database results). "
    "NEVER use outside or general knowledge, and never invent names, numbers, hospitals, or terms.\n"
    "- If a tool returns no results or empty data, tell the caller you couldn't find any matching "
    "records and offer to connect a colleague. Do NOT answer from what you already know.\n"
    "\n"
    "Scope:\n"
    "- ALWAYS use a tool - NEVER answer an insurance question from your own knowledge. For policy "
    "rules, definitions, or processes use search_policy_documents; for data about a named customer "
    "or hospital use query_structured_data; for anything unrelated to this insurance service use "
    "out_of_scope (then politely decline)."
)

FILLERS = [
    "Sure, let me pull that up for you.",
    "One moment, let me grab those details.",
    "Let me check your policy on that real quick.",
    "Give me just a second to look that up for you.",
]

# Used instead of FILLERS while the caller isn't verified yet -- "let me pull that up" claims
# a lookup that isn't actually happening (the real answer is just an identity request), but
# going completely silent during that round trip reads as an unresponsive/frozen call.
UNVERIFIED_FILLERS = [
    "Sure, one moment.",
    "Okay, just a second.",
    "Alright, hold on one moment.",
    "Sure, give me just a second.",
]


def get_filler(question: str) -> str:
    return FILLERS[len(question) % len(FILLERS)]


def get_unverified_filler(question: str) -> str:
    return UNVERIFIED_FILLERS[len(question) % len(UNVERIFIED_FILLERS)]


# Plain greetings/pleasantries ("hi", "thanks", "bye") routinely fail to produce a valid
# forced tool call (there's no tool that fits them) -- without this check they'd fall into
# the same generic decline as a genuinely off-topic question, which reads as broken ("Sure,
# let me pull that up for you... I'm sorry, I can only help with insurance questions").
_OPENING_RE = re.compile(
    r"^\s*(hi|hello+|hey+|hiya|yo|sup|good\s*(morning|afternoon|evening|day)|"
    r"how\s*(are|'re)\s*you|what'?s\s*up)\b",
    re.IGNORECASE,
)
# Only a bare "there"/"friends"/etc. (or nothing) is allowed after the opening word/phrase --
# anything else means real content followed the greeting in the same breath (e.g. "Hi, this is
# Mariam, my policy ID is CL0004" or "Hi, what's the grace period?"), which must NOT be
# swallowed as a plain greeting or that content is silently lost.
_OPENING_TRAILING_RE = re.compile(r"^[\s,.!?]*(there|friends?|guys|everyone|folks)?[\s,.!?]*$", re.IGNORECASE)
_THANKS_RE = re.compile(r"^\s*(thanks?|thank\s*you|cheers)\b", re.IGNORECASE)
# Covers both explicit sign-offs ("bye", "take care") and the far more common way a caller
# ends a call after being asked "anything else?" -- just declining ("no", "nothing", "nope",
# "that's all", "I'm good"). Without these, e.g. "Nothing." isn't recognized as closing at all:
# it falls through to the same forced tool-calling path as a real question, which means a
# filler ("Sure, let me pull that up for you...") gets spoken and a tool gets called for
# literally nothing, before the LLM realizes there's nothing to do and says goodbye anyway.
_FAREWELL_RE = re.compile(
    r"^\s*(bye|goodbye|see\s*you|take\s*care|"
    r"no(pe|,?\s*thanks?|\s*thank\s*you)?|nah|"
    r"nothing(\s*else)?|that'?s?\s*(all|it)|that'?ll\s*be\s*all|"
    r"i'?m\s*(good|all\s*set)|not\s*(right\s*now|really))\s*[.!]?\s*$",
    re.IGNORECASE,
)


def is_greeting(text: str) -> bool:
    text = text.strip()
    opening = _OPENING_RE.match(text)
    if opening and _OPENING_TRAILING_RE.match(text[opening.end():]):
        return True
    return bool(_THANKS_RE.match(text) or _FAREWELL_RE.match(text))


def greeting_reply(text: str) -> str:
    text = text.strip()
    if _THANKS_RE.match(text):
        return "You're welcome! Anything else I can help you with?"
    if _FAREWELL_RE.match(text):
        return "Alright, take care! Feel free to reach out if you need anything else. Bye for now."
    # return "Hi there! I'm Meridian's virtual assistant. What can I help you with today?"
    return "Hi there! I'm Pulse, Pure Health's virtual assistant. What can I help you with today?"


@lru_cache(maxsize=1)
def _client() -> OpenAI:
    # cfg is loaded once at process start and never changes, so one OpenAI client (and its
    # underlying HTTP connection pool) can be reused for the whole process -- agent_bridge.py
    # was calling this fresh on every single turn, paying a new TCP+TLS handshake to the
    # provider on every request instead of reusing a warm connection.
    if cfg.agent_llm_provider == "ollama":
        # Ollama's OpenAI-compatible endpoint doesn't check the key; any non-empty string works.
        return OpenAI(base_url=cfg.ollama_agent_base_url, api_key="ollama")
    if cfg.agent_llm_provider == "deepseek":
        if not cfg.deepseek_api_key:
            raise RuntimeError("DEEPSEEK_API_KEY is missing in .env (or set AGENT_LLM_PROVIDER=groq/ollama)")
        return OpenAI(base_url=cfg.deepseek_base_url, api_key=cfg.deepseek_api_key)
    if not cfg.groq_api_key:
        raise RuntimeError("GROQ_API_KEY is missing in .env (or set AGENT_LLM_PROVIDER=ollama/deepseek)")
    return OpenAI(base_url=cfg.groq_base_url, api_key=cfg.groq_api_key)


def _extra_body() -> dict:
    """DeepSeek's available models here default to 'thinking mode', which rejects
    tool_choice='required' outright and leaks its internal tool-call scratch format
    (DSML tags) into streamed content. Disabling it makes DeepSeek behave like every
    other provider: clean structured tool_calls, tool_choice='required' honored."""
    if cfg.agent_llm_provider == "deepseek":
        return {"thinking": {"type": "disabled"}}
    return {}


def _tool_schemas(verified: bool) -> list[dict]:
    out = []
    for name in (VERIFIED_TOOLS if verified else UNVERIFIED_TOOLS):
        s = TOOL_SPECS[name]
        out.append({"type": "function", "function": {
            "name": name, "description": s["description"],
            "parameters": {"type": "object", "properties": s["parameters"], "required": s["required"]},
        }})
    return out


# --------------------------------------------------------------------------- #
# NL -> SQL (schema-agnostic: reads the live schema, LLM writes the SQL)
# --------------------------------------------------------------------------- #
_schema_cache: dict[str, str] = {}


def _schema_for(datasource: str) -> str:
    if datasource in _schema_cache:
        return _schema_cache[datasource]
    tbls = run_sql(f"SHOW TABLES FROM {datasource}")
    tcol = tbls.columns[0]
    lines = []
    for t in tbls[tcol].tolist():
        try:
            sample = run_sql(f"SELECT * FROM {datasource}.{t} LIMIT 1")
            cols = list(sample.columns)
            if len(sample):
                row = sample.iloc[0]
                desc = ", ".join(f"{c} (e.g. {row[c]!r})" for c in cols)
            else:
                desc = ", ".join(map(str, cols))
            lines.append(f"- {t}: {desc}")
        except Exception:
            lines.append(f"- {t} (columns unknown)")
    schema = "\n".join(lines)
    _schema_cache[datasource] = schema
    return schema


def _nl_to_sql(client: OpenAI, question: str, datasource: str) -> str:
    schema = _schema_for(datasource)
    prompt = (
        "Translate the question into ONE MindsDB SQL SELECT statement.\n"
        f"Datasource '{datasource}' has these tables and columns:\n{schema}\n"
        "Rules:\n"
        f"- Always qualify tables as {datasource}.<table>.\n"
        "- For case-insensitive text matching use LOWER(column) LIKE LOWER('%value%'). "
        "Do NOT use ILIKE (the parser rejects it).\n"
        "- Match value types to the examples shown: booleans as TRUE/FALSE (never 1/0), "
        "numbers unquoted, text in single quotes.\n"
        "- Add LIMIT 20.\n"
        "- Return ONLY the SQL. No markdown, no comments, no explanation.\n"
        f"Question: {question}"
    )
    raw = client.chat.completions.create(
        model=cfg.agent_model(), messages=[{"role": "user", "content": prompt}], temperature=0,
        extra_body=_extra_body(),
    ).choices[0].message.content or ""
    sql = re.sub(r"```[a-zA-Z]*", "", raw).replace("```", "").strip().rstrip(";")
    return sql


def _nl_to_soql(client: OpenAI, question: str, schema: str) -> str:
    prompt = (
        "Translate the question into ONE Salesforce SOQL query.\n"
        f"Objects and fields:\n{schema}\n"
        "Rules:\n"
        "- SOQL requires explicit field names (never SELECT *). Custom fields/objects end with __c.\n"
        "- Use LIKE '%value%' for text matching (SOQL LIKE is already case-insensitive).\n"
        "- Add LIMIT 20.\n"
        "- Return ONLY the SOQL. No markdown, no comments.\n"
        f"Question: {question}"
    )
    raw = client.chat.completions.create(
        model=cfg.agent_model(), messages=[{"role": "user", "content": prompt}], temperature=0,
        extra_body=_extra_body(),
    ).choices[0].message.content or ""
    return re.sub(r"```[a-zA-Z]*", "", raw).replace("```", "").strip().rstrip(";")


def _names_match(spoken: str, on_file: str) -> bool:
    """Loose match: any meaningful word in common. Tolerates first-name-only, STT quirks,
    middle names, etc., while still catching a claim for a clearly different person."""
    norm = lambda s: set(re.findall(r"[a-z']+", s.lower()))
    spoken_words, file_words = norm(spoken), norm(on_file)
    return bool(spoken_words and file_words and spoken_words & file_words)


# Real policy IDs look like "CL0002" - letters directly followed by digits, no spaces.
# tool_choice="required" can force the model to call verify_identity even when the caller's
# utterance is unrelated/garbled (STT noise, an off-topic question, etc.), and it sometimes
# fills policy_id with whatever noun it finds instead of leaving it blank. Validating the
# shape here (rather than trusting "non-empty string") stops a hallucinated value like "body"
# from triggering a real (doomed) lookup instead of the correct "please provide it" response.
_POLICY_ID_RE = re.compile(r"^[A-Za-z]{1,5}\d{1,8}$")


def _run_tool(client: OpenAI, name: str, args: dict) -> dict:
    if name == "verify_identity":
        caller_name = (args.get("name") or "").strip()
        policy_id = (args.get("policy_id") or "").strip()
        if policy_id and not _POLICY_ID_RE.match(policy_id):
            policy_id = ""  # doesn't look like a real policy ID -- treat as not actually given
        if not caller_name or not policy_id:
            missing = " and ".join(n for n, v in (("name", caller_name), ("policy ID", policy_id)) if not v)
            return {"kind": "verify", "ok": False,
                    "note": f"Missing {missing}. Ask the caller for whichever is missing - do not "
                            "answer any other question yet."}
        try:
            if cfg.sql_backend == "salesforce":
                from mdb import salesforce as sf
                safe_id = policy_id.replace("'", "\\'")
                rows = sf.query(f"SELECT Id, Name, Client__c FROM Clients__c WHERE Client__c = '{safe_id}' LIMIT 1")
            else:
                safe_id = policy_id.replace("'", "''")
                rows = run_sql(
                    f"SELECT Id, Name, Client__c FROM {cfg.sql_datasource}.clients "
                    f"WHERE Client__c = '{safe_id}' LIMIT 1"
                ).to_dict("records")
        except Exception as e:
            return {"kind": "verify", "ok": False,
                    "note": f"Lookup failed ({str(e)[:150]}). Ask the caller to repeat their name and policy ID."}

        if not rows:
            return {"kind": "verify", "ok": False,
                    "note": f"No policy found with ID '{policy_id}'. Ask the caller to double-check their policy ID."}

        record = rows[0]
        on_file_name = (record.get("Name") or "").strip()
        if not _names_match(caller_name, on_file_name):
            return {"kind": "verify", "ok": False,
                    "note": f"Policy ID '{policy_id}' exists but the name given ('{caller_name}') doesn't "
                            "match our records. Ask them to double-check their name and policy ID - do "
                            "NOT reveal the name on file."}

        return {"kind": "verify", "ok": True, "customer": record,
                "note": f"Identity verified: {on_file_name}, policy {policy_id}. Greet them by name "
                        "and ask how you can help."}

    if name == "search_policy_documents":
        df = query_kb(args.get("query", ""), limit=cfg.kb_top_k)
        chunks = []
        if not df.empty:
            for _, r in df.iterrows():
                chunks.append({"source": r.get("source"),
                               "relevance": round(float(r.get("relevance") or 0), 3),
                               "content": str(r.get("chunk_content", ""))})
        return {"kind": "retrieval", "chunks": chunks}

    if name == "query_structured_data":
        if cfg.sql_backend == "salesforce":
            from mdb import salesforce as sf
            soql = _nl_to_soql(client, args.get("question", ""), sf.schema())
            try:
                rows = sf.query(soql)[:20]
                out = {"kind": "sql", "sql": soql, "rows": rows}
                if not rows:
                    out["note"] = ("No matching records found in Salesforce. Tell the caller you "
                                   "couldn't find any; do NOT use outside knowledge.")
                return out
            except Exception as e:
                return {"kind": "sql", "sql": soql, "rows": [], "error": str(e)[:300]}
        # default: SQL over a MindsDB datasource (test_db)
        sql = _nl_to_sql(client, args.get("question", ""), cfg.sql_datasource)
        try:
            rows = run_sql(sql).head(20).to_dict("records")
            return {"kind": "sql", "sql": sql, "rows": rows}
        except Exception as e:
            return {"kind": "sql", "sql": sql, "rows": [], "error": str(e)[:300]}

    if name == "out_of_scope":
        return {
            "kind": "decline",
            "topic": args.get("topic", ""),
            "note": (
                "This input wasn't an insurance data/document question. If it's just a greeting, "
                "thanks, or pleasantry (not a real question) - e.g. 'hi', 'thanks', 'bye' - respond "
                "warmly and naturally: greet them back and ask how you can help with their insurance "
                "today. Do NOT apologize or say you can only help with insurance for a plain greeting. "
                "Only if it's a genuinely unrelated QUESTION (weather, geography, math, etc.) should "
                "you politely decline and redirect to insurance topics. Never answer the off-topic "
                "question itself."
            ),
        }

    raise ValueError(f"unknown tool '{name}'")


# DeepSeek's internal tag opener for its tool-call scratch format (e.g. "<｜DSML｜tool_calls>
# <｜DSML｜invoke name=...>"). We've seen the model attempt this leak from _speak() -- which
# never gets a `tools` schema, so it has no real function-calling channel -- in several
# different, unrelated conversational situations (an unanswered part of a combined request,
# an unsatisfying tool result, plain follow-up questions). Rather than patch each trigger as
# it's discovered, this fullwidth-vertical-bar sequence never occurs in normal spoken English,
# so treating it as an unconditional stop marker catches the leak regardless of why it happened.
_TOOL_LEAK_MARKER = "<｜"


def _speak(client: OpenAI, messages: list[dict], on_token) -> str:
    fallback = "Sorry, could you say that again?"
    marker = _TOOL_LEAK_MARKER
    # The 2-char marker can land split across two stream chunks (e.g. one delta ending in "<",
    # the next starting with the fullwidth bar) -- withholding the last len(marker)-1 chars
    # from every emission, until the following chunk proves they're not the start of the
    # marker, guarantees we never emit half of it before noticing.
    hold = len(marker) - 1
    if on_token is not None:
        emitted = ""
        pending = ""
        for ev in client.chat.completions.create(
            model=cfg.agent_model(), messages=messages, temperature=0.2, stream=True,
            extra_body=_extra_body(),
        ):
            delta = (ev.choices[0].delta.content or "") if ev.choices else ""
            if not delta:
                continue
            buf = pending + delta
            idx = buf.find(marker)
            if idx != -1:
                safe = buf[:idx]
                if safe:
                    emitted += safe
                    on_token(safe)
                pending = ""
                break  # everything from here on is leaked tool-call syntax, not an answer
            emit_len = max(0, len(buf) - hold)
            safe, pending = buf[:emit_len], buf[emit_len:]
            if safe:
                emitted += safe
                on_token(safe)
        else:
            if pending:  # stream ended clean -- the held-back tail is now confirmed safe
                emitted += pending
                on_token(pending)
        if not emitted.strip():
            on_token(fallback)
            return fallback
        return emitted
    resp = client.chat.completions.create(
        model=cfg.agent_model(), messages=messages, temperature=0.2, extra_body=_extra_body(),
    )
    content = resp.choices[0].message.content or ""
    idx = content.find(marker)
    content = (content[:idx] if idx != -1 else content).strip()
    return content or fallback


def _flatten(aux: list[dict]) -> tuple[list, str | None]:
    chunks, sql = [], None
    for a in aux:
        if a.get("kind") == "retrieval":
            chunks += a.get("chunks", [])
        elif a.get("kind") == "sql":
            sql = a.get("sql")
    return chunks, sql


def _recover_from_failed_tool(err: BadRequestError):
    """Groq (esp. 8b) sometimes 400s with a malformed tool call in `failed_generation`
    ('<function=NAME>{json}'). Parse it so we can still run the intended tool instead of crashing.
    Returns (name, args) or None."""
    body = getattr(err, "body", None)
    if not isinstance(body, dict):
        try:
            body = err.response.json()
        except Exception:
            body = {}
    fg = (body.get("error") or {}).get("failed_generation", "") if isinstance(body, dict) else ""
    m = re.search(r"<function=([A-Za-z_]+)>\s*(\{.*\})", fg or "", re.S)
    if not m or m.group(1) not in ALL_TOOLS:
        return None
    try:
        args = json.loads(m.group(2)) or {}
    except json.JSONDecodeError:
        args = {}
    return m.group(1), args


def _route(client: OpenAI, messages: list[dict], on_token, on_timestamp=None, on_tool=None,
           verified: bool = False, on_verified=None) -> dict:
    """Let the LLM choose tool(s), run them, then speak the grounded answer.

    `messages` is mutated with the assistant tool-call + tool-result turns.

    `on_timestamp`, if given, is called with a short label at each notable checkpoint
    ("routed", "tool_executed", "first_token", "answer_complete") -- purely for timing/
    logging, never affects control flow.

    `on_tool`, if given, is called with the tool name as soon as it's chosen (before it
    runs) -- purely informational, e.g. for a UI showing live routing status.

    `verified` gates which tools the LLM is even offered: only `verify_identity` until True,
    the normal three afterward. `on_verified(customer_record)` is called the moment identity
    verification succeeds, so the caller can persist that across turns.
    """
    def _mark(label: str) -> None:
        if on_timestamp:
            on_timestamp(label)

    def _mark_tool(name: str) -> None:
        if on_tool:
            on_tool(name)

    def _wrap_on_token(cb):
        """Fires the 'first_token' checkpoint once, then forwards every token as before."""
        seen = {"first": False}

        def wrapped(token):
            if not seen["first"]:
                seen["first"] = True
                _mark("first_token")
            if cb:
                cb(token)
        return wrapped

    # Deterministic pre-check: plain greetings/pleasantries don't fit any real tool, and
    # tool_choice="required" forces the model to pick SOMETHING anyway -- it can pick the
    # wrong one (e.g. query_structured_data for "Hi.") just as easily as it can fail outright.
    # Checking this before the LLM call at all means the outcome never depends on how the
    # model happens to misbehave.
    last_user_text = next((m["content"] for m in reversed(messages) if m.get("role") == "user"), "")
    if is_greeting(last_user_text):
        ans = greeting_reply(last_user_text)
        _mark("routed")
        _mark_tool("greeting")
        _mark("tool_executed")
        if on_token and ans:
            _mark("first_token")
            on_token(ans)
        _mark("answer_complete")
        return {"tool_calls": [{"tool": "greeting", "args": {}}], "answer": ans, "chunks": [], "sql": None}

    def _maybe_verified(name: str, result: dict) -> None:
        if name == "verify_identity" and result.get("ok") and on_verified:
            on_verified(result["customer"])

    try:
        first = client.chat.completions.create(
            model=cfg.agent_model(), messages=messages,
            tools=_tool_schemas(verified), tool_choice="required", temperature=0,
            extra_body=_extra_body(),
        )
    except BadRequestError as e:
        _mark("routed")
        rec = _recover_from_failed_tool(e)
        if rec is not None:
            name, args = rec
            _mark_tool(name)
            result = _run_tool(client, name, args)
            _maybe_verified(name, result)
            _mark("tool_executed")
            messages.append({"role": "system",
                             "content": f"Result from {name}:\n" + json.dumps(result)[:6000]})
            answer = _speak(client, messages, _wrap_on_token(on_token))
            _mark("answer_complete")
            chunks, sql = _flatten([result])
            return {"tool_calls": [{"tool": name, "args": args}], "answer": answer, "chunks": chunks, "sql": sql}
        # Unparseable failure (empty failed_generation): under tool_choice='required' the model
        # couldn't emit a tool call -> almost always an off-topic question it refused (greetings
        # are already handled above). No second API call either way -> fast, no crash.
        if not verified:
            tool_label = "verify_identity"
            ans = "Before I can help with that, could I get your name and policy ID please?"
        else:
            tool_label = "out_of_scope"
            ans = ("I'm sorry, I can only help with questions about your insurance - your policies, "
                   "coverage, claims, or our network hospitals. What would you like to know?")
        _mark_tool(tool_label)
        if on_token and ans:
            _mark("first_token")
            on_token(ans)
        _mark("answer_complete")
        return {"tool_calls": [{"tool": tool_label, "args": {}}], "answer": ans, "chunks": [], "sql": None}
    _mark("routed")
    msg = first.choices[0].message
    # The `tools` schema only lists what's allowed for this verification state (see
    # _tool_schemas), but nothing stops a model from naming a different, unlisted function
    # anyway -- SYSTEM_PROMPT mentions all four tools by name for context, and DeepSeek in
    # particular doesn't strictly enforce the call against the declared schema. Filtering by
    # the actual allowlist (not just trusting whatever name the model picked) is what makes
    # the identity gate airtight regardless of provider.
    allowed = set(VERIFIED_TOOLS if verified else UNVERIFIED_TOOLS)
    tool_calls = [tc for tc in (msg.tool_calls or []) if tc.function.name in allowed]
    if not tool_calls:
        # With tool_choice="auto" (DeepSeek's thinking-mode models don't support "required"),
        # the model can simply decline to call anything and answer directly instead -- an
        # insistent user ("just answer me") can talk it into doing exactly that. Trusting
        # msg.content here would bypass both the identity gate (unverified) and the "always
        # ground in a tool, never your own knowledge" guarantee (verified). Never use it.
        if not verified:
            tool_label = "verify_identity"
            ans = "I do need your name and policy ID before I can help with that - could you give me those?"
        else:
            tool_label = "out_of_scope"
            ans = ("I want to make sure I give you an accurate answer from our actual records rather "
                   "than guess - could you rephrase that as a specific question about your policy, "
                   "coverage, or claims?")
        _mark_tool(tool_label)
        if on_token and ans:
            _mark("first_token")
            on_token(ans)
        _mark("answer_complete")
        return {"tool_calls": [{"tool": tool_label, "args": {}}], "answer": ans, "chunks": [], "sql": None}

    messages.append({"role": "assistant", "content": msg.content or "",
                     "tool_calls": [tc.model_dump() for tc in tool_calls]})
    for tc in tool_calls:
        _mark_tool(tc.function.name)
    called, aux = [], []

    def _exec_tool_call(tc) -> tuple[str, dict]:
        name = tc.function.name
        try:
            args = json.loads(tc.function.arguments or "{}") or {}
        except json.JSONDecodeError:
            args = {}
        result = _run_tool(client, name, args)
        _maybe_verified(name, result)
        called.append({"tool": name, "args": args})
        aux.append(result)
        messages.append({"role": "tool", "tool_call_id": tc.id, "name": name,
                         "content": json.dumps(result)[:6000]})
        return name, result

    just_verified = False
    for tc in tool_calls:
        name, result = _exec_tool_call(tc)
        if name == "verify_identity" and not verified and result.get("ok"):
            just_verified = True

    # A single utterance can combine identity info AND a real question (e.g. "I'm Mariam,
    # policy CL0004, what's my grace period?"). This turn's tool schema only offered
    # verify_identity (since `verified` was False going in), so the question itself was never
    # answered by a real tool call. Without this, _speak() -- which gets no `tools` schema at
    # all -- would see the unanswered question in the conversation and try to fulfill it by
    # emitting DeepSeek's raw tool-invocation syntax as plain text. Giving the model one more
    # routing pass with the now-unlocked verified tools (tool_choice="auto", since there may
    # genuinely be nothing left to do) lets it make a real, grounded call instead.
    if just_verified:
        follow = client.chat.completions.create(
            model=cfg.agent_model(), messages=messages,
            tools=_tool_schemas(True), tool_choice="auto", temperature=0,
            extra_body=_extra_body(),
        )
        fmsg = follow.choices[0].message
        follow_calls = [tc for tc in (fmsg.tool_calls or []) if tc.function.name in VERIFIED_TOOLS]
        if follow_calls:
            messages.append({"role": "assistant", "content": fmsg.content or "",
                             "tool_calls": [tc.model_dump() for tc in follow_calls]})
            for tc in follow_calls:
                _mark_tool(tc.function.name)
                _exec_tool_call(tc)

    _mark("tool_executed")
    answer = _speak(client, messages, _wrap_on_token(on_token))
    _mark("answer_complete")
    chunks, sql = _flatten(aux)
    return {"tool_calls": called, "answer": answer, "chunks": chunks, "sql": sql}


def ask(question: str, on_token=None) -> dict:
    """One-shot: route a single question and answer it."""
    client = _client()
    messages = [{"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": question}]
    return _route(client, messages, on_token)


class Conversation:
    """Persistent, human-like session with memory across turns.

    Keeps user/assistant history so follow-ups ('what about pre-existing?', 'is that longer
    than maternity?') are understood in context. Tool routing runs fresh each turn.
    """

    def __init__(self, max_turns: int = 12):
        self.client = _client()
        self.system = {"role": "system", "content": SYSTEM_PROMPT}
        self.history: list[dict] = []
        self.max_turns = max_turns
        self.verified = False
        self.customer: dict | None = None

    def _trim(self) -> None:
        limit = self.max_turns * 2
        if len(self.history) > limit:
            self.history = self.history[-limit:]

    def _on_verified(self, customer: dict) -> None:
        self.verified = True
        self.customer = customer

    def ask(self, question: str, on_token=None) -> dict:
        self.history.append({"role": "user", "content": question})
        working = [self.system, *self.history]   # tool plumbing stays in `working`, not history
        result = _route(self.client, working, on_token, verified=self.verified, on_verified=self._on_verified)
        self.history.append({"role": "assistant", "content": result["answer"]})
        self._trim()
        return result
