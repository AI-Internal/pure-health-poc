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
from typing import Generator, Optional

from mdb.agent import SYSTEM_PROMPT, _client, _route, get_filler

logger = logging.getLogger(__name__)

_SENTINEL = object()


def generate(text: str, history: Optional[list[dict]] = None, **_ignored) -> Generator[str, None, None]:
    """Route `text` through the tool-calling agent, yielding an instant filler then the
    grounded, tool-backed answer as it streams. Signature-compatible with LLM.generate()
    (extra kwargs like use_system_prompt are accepted and ignored -- the agent always
    uses its own system prompt and always routes through a tool)."""
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    if history:
        messages.extend(history)
    messages.append({"role": "user", "content": text})

    q: queue.Queue = queue.Queue()

    def on_token(token: str) -> None:
        q.put(token)

    def worker() -> None:
        q.put(get_filler(text) + " ")
        try:
            client = _client()
            _route(client, messages, on_token)
        except Exception as e:
            logger.exception(f"🧰💥 agent_bridge: tool-routing failed: {e}")
            q.put("Sorry, I'm having trouble reaching that system right now. Could you try again?")
        finally:
            q.put(_SENTINEL)

    threading.Thread(target=worker, daemon=True, name="agent-bridge-worker").start()

    while True:
        item = q.get()
        if item is _SENTINEL:
            break
        yield item
