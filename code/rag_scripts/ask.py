"""Ask the voice-agent router. Prints an instant filler, then streams the spoken answer.

    python scripts/ask.py "what is the waiting period for maternity?"
    python scripts/ask.py "how do I file a claim?" --show-chunks
"""
import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mdb.agent import ask, get_filler


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("question")
    ap.add_argument("--show-chunks", action="store_true")
    args = ap.parse_args()

    t0 = time.time()
    # print(f"[filler] {get_filler(args.question)}")   # voice layer would speak this instantly
    print("\n[answer] ", end="", flush=True)
    result = ask(args.question, on_token=lambda t: print(t, end="", flush=True))
    dt = time.time() - t0

    tools = ", ".join(c["tool"] for c in result["tool_calls"]) or "none"
    print(f"\n\n[tool: {tools}  |  {dt:.1f}s]")

    if result.get("sql"):
        print(f"[sql: {result['sql']}]")

    if args.show_chunks and result["chunks"]:
        print("--- snippets ---")
        for c in result["chunks"]:
            print(f"[{c['relevance']:.3f}] {c['source']}: {c['content'][:140].strip()}...")


if __name__ == "__main__":
    main()
