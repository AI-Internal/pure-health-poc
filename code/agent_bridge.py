"""Adapts mdb.agent's callback-based tool routing into a plain token generator,
so speech_pipeline_manager can consume it exactly like llm_module.LLM.generate().

mdb.agent._route() is a blocking call that streams the final answer via an on_token
callback (it can't stream earlier, since it first needs a complete, non-streamed tool-call
decision from the LLM before it knows what to say). To fit our generator-based pipeline
without changing that pipeline's consumption code, we run _route() on a background thread
and forward its on_token callbacks through a queue that this generator yields from.

An instant filler phrase is yielded first (queued before the background thread even starts
its slow tool-routing work), so TTS has something to speak immediately instead of the caller
sitting in silence during the tool round trip.
"""
from __future__ import annotations

import logging
import queue
import threading
import time
from pathlib import Path
from typing import Generator, Optional

from config import cfg
from mdb.agent import SYSTEM_PROMPT, _client, _route, get_filler, get_unverified_filler, is_greeting

logger = logging.getLogger(__name__)

_SENTINEL = object()

# Speculative partial-transcript generations can fire multiple times per utterance as the
# turn-detection model's prediction evolves (see speech_pipeline_manager.py's on_potential_sentence).
# Each one that reaches Groq/Salesforce is a real, non-cancellable API call -- and Groq's rate
# limit here is tokens-PER-MINUTE, not just concurrency, so firing 2-3x per utterance burns
# through the budget fast and causes silent multi-second retry-backoff delays (openai's client
# retries 429s transparently) on the legitimate request too. Wait briefly before spending any
# real API call, so a newer generation superseding this one cancels it before it ever starts.
DEBOUNCE_SECONDS = 0.6

# Bounds token cost per call so a long-running conversation doesn't creep toward the TPM limit
# just from re-sending an ever-growing history on every single turn.
MAX_HISTORY_MESSAGES = 16

# Dedicated, compact per-turn timing log -- separate from server.log so it's easy to
# scan on its own. One line per user turn: input, tool used, up to 7 timing checkpoints.
_TIME_LOG_PATH = Path(__file__).resolve().parent.parent / "server_time_logs.log"
time_logger = logging.getLogger("agent_bridge.timing")
time_logger.setLevel(logging.INFO)
time_logger.propagate = False  # don't also duplicate these lines into server.log
if not time_logger.handlers:
    _handler = logging.FileHandler(_TIME_LOG_PATH)
    _handler.setFormatter(logging.Formatter("%(asctime)s | %(message)s", datefmt="%H:%M:%S"))
    time_logger.addHandler(_handler)


def generate(
    text: str,
    history: Optional[list[dict]] = None,
    abort_event: Optional[threading.Event] = None,
    verified: bool = False,
    on_verified=None,
    on_tool_status=None,
    **_ignored,
) -> Generator[str, None, None]:
    """Route `text` through the tool-calling agent, yielding an instant filler then the
    grounded, tool-backed answer as it streams. Signature-compatible with LLM.generate()
    (extra kwargs like use_system_prompt are accepted and ignored -- the agent always
    uses its own system prompt and always routes through a tool).

    `abort_event`, if given, is polled while waiting for the next chunk. The Groq/Salesforce
    calls inside the background worker are blocking and can't be interrupted mid-flight, but
    as soon as abort_event is set this generator stops yielding immediately (instead of only
    reacting once the next chunk happens to arrive, which could be many seconds later) -- that
    lets the pipeline's abort handshake complete right away instead of hitting its own timeout,
    which was adding several extra seconds of dead time before the next real request could start.
    """
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    if history:
        messages.extend(history[-MAX_HISTORY_MESSAGES:])
    messages.append({"role": "user", "content": text})

    q: queue.Queue = queue.Queue()

    def on_token(token: str) -> None:
        q.put(token)

    def _tool_status(stage: str, detail: str) -> None:
        # Purely informational -- lets the UI narrate what the agent is doing right now.
        # Never raise out of a status callback; a UI-only feature must not break routing.
        if on_tool_status:
            try:
                on_tool_status(stage, detail)
            except Exception:
                logger.exception("🧰📡💥 agent_bridge: on_tool_status callback failed")

    def worker() -> None:
        _tool_status("stage", "start")
        # "Let me pull that up" claims a lookup that isn't actually happening until the caller
        # is verified (the real answer before that is just an identity request), so it gets a
        # plain, neutral filler instead -- something to fill the round-trip silence without
        # contradicting the answer that follows. Both are skipped for greetings/pleasantries,
        # where nothing is being looked up either.
        if not is_greeting(text):
            q.put((get_filler(text) if verified else get_unverified_filler(text)) + " ")
        start = time.time()
        # Bounded to 7 checkpoints total: "start" + up to 6 more from _route (routed,
        # tool_executed, first_token, answer_complete) plus our own final "done".
        checkpoints: list[tuple[str, float]] = [("start", start)]

        def on_timestamp(label: str) -> None:
            if len(checkpoints) < 7:
                checkpoints.append((label, time.time()))
            _tool_status("stage", label)

        def on_tool(name: str) -> None:
            _tool_status("tool", name)

        try:
            client = _client()
            result = _route(
                client, messages, on_token, on_timestamp=on_timestamp, on_tool=on_tool,
                verified=verified, on_verified=on_verified,
            )
            if len(checkpoints) < 7:
                checkpoints.append(("done", time.time()))
            tools = ", ".join(c["tool"] for c in result["tool_calls"]) or "none"
            times = " ".join(f"{label}={t - start:.2f}s" for label, t in checkpoints)
            time_logger.info(
                f'input="{text[:100]}" | tool={tools} | '
                f'llm={cfg.agent_llm_provider}:{cfg.agent_model()} | {times}'
            )
        except Exception as e:
            if len(checkpoints) < 7:
                checkpoints.append(("error", time.time()))
            times = " ".join(f"{label}={t - start:.2f}s" for label, t in checkpoints)
            time_logger.info(
                f'input="{text[:100]}" | tool=ERROR | '
                f'llm={cfg.agent_llm_provider}:{cfg.agent_model()} | {times}'
            )
            logger.exception(f"🧰💥 agent_bridge: tool-routing failed: {e}")
            q.put("Sorry, I'm having trouble reaching that system right now. Could you try again?")
            _tool_status("stage", "error")
        finally:
            q.put(_SENTINEL)

    # Debounce before starting any real work. is_greeting() checks skip this -- greetings
    # never touch Groq/Salesforce anyway, so there's nothing to save by delaying them.
    if not is_greeting(text):
        waited = 0.0
        step = 0.05
        while waited < DEBOUNCE_SECONDS:
            if abort_event is not None and abort_event.is_set():
                logger.info("🧰🛑 agent_bridge: generation superseded during debounce, never started")
                return
            time.sleep(step)
            waited += step

    threading.Thread(target=worker, daemon=True, name="agent-bridge-worker").start()

    while True:
        if abort_event is not None and abort_event.is_set():
            logger.info("🧰🛑 agent_bridge: generation superseded, stopping consumption early")
            return
        try:
            item = q.get(timeout=0.1)
        except queue.Empty:
            continue
        if item is _SENTINEL:
            break
        yield item
