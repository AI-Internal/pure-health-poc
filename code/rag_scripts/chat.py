"""Persistent, human-like voice-agent chat. Keeps the conversation going until you end it.

    python scripts/chat.py

Type your questions naturally; follow-ups are understood in context. Say 'bye', 'exit',
or 'quit' (or press Ctrl+C) to end the call.
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mdb.agent import Conversation, get_filler

END_WORDS = {"bye", "goodbye", "exit", "quit", "q", "that's all", "thats all",
             "no thanks", "nothing", "done", "stop", "end", "end call", "end chat", 
             "end conversation", "no thank you", "no", "nope"}


def main() -> None:
    convo = Conversation()
    print("Assistant: Hi there! I'm your insurance assistant. How can I help you today?")
    print("           (say 'bye' anytime to end the call)\n")

    while True:
        try:
            question = input("You: ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nAssistant: Alright, take care. Goodbye!")
            break

        if not question:
            continue
        if question.lower() in END_WORDS:
            print("Assistant: Thanks for calling. Take care, and reach out anytime. Goodbye!")
            break

        # Filler plays instantly (in voice, TTS speaks this while retrieval runs).
        # print(f"Assistant: {get_filler(question)}")
        print("Assistant: ", end="", flush=True)
        t0 = time.time()
        result = convo.ask(question, on_token=lambda t: print(t, end="", flush=True))
        dt = time.time() - t0
        tools = ", ".join(c["tool"] for c in result["tool_calls"]) or "none"
        print(f"\n[tool: {tools}  |  {dt:.1f}s]\n")


if __name__ == "__main__":
    main()
