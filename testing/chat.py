"""Interactive text chat against the full agent (tool routing + RAG + Salesforce).

Reads the same MindsDB/Salesforce/Groq config as the running voice app (code/.env),
but doesn't touch any app code -- just imports it read-only. Safe to run anytime,
including while the voice app itself is running.

    python testing/chat.py

Type a question, see which tool got called and the answer. Ctrl+C or 'bye' to quit.
"""
import sys
import time
from pathlib import Path

# code/ holds config.py, mdb/, agent_bridge.py -- add it to the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "code"))

from mdb.agent import Conversation  # noqa: E402

END_WORDS = {"bye", "goodbye", "exit", "quit", "q", "done", "stop"}


def main() -> None:
    convo = Conversation()
    print("Testing the agent (RAG + Salesforce tool routing). Type 'bye' to quit.\n")

    while True:
        try:
            question = input("You: ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nBye.")
            break

        if not question:
            continue
        if question.lower() in END_WORDS:
            print("Bye.")
            break

        print("Agent: ", end="", flush=True)
        t0 = time.time()
        result = convo.ask(question, on_token=lambda t: print(t, end="", flush=True))
        dt = time.time() - t0

        tools = ", ".join(c["tool"] for c in result["tool_calls"]) or "none"
        print(f"\n[tool: {tools}  |  {dt:.1f}s]")
        if result.get("sql"):
            print(f"[query: {result['sql']}]")
        if result.get("chunks"):
            for c in result["chunks"]:
                print(f"[kb: {c['relevance']:.3f} {c['source']}] {c['content'][:100].strip()}...")
        print()


if __name__ == "__main__":
    main()
