"""Test the RAG knowledge base directly, bypassing tool routing.

    python testing/query_kb.py "how do I file a claim?"
    python testing/query_kb.py "waiting period for maternity" --limit 3
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "code"))

from mdb.knowledge_base import query_kb  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("query")
    ap.add_argument("--limit", type=int, default=5)
    args = ap.parse_args()

    df = query_kb(args.query, limit=args.limit)
    if df.empty:
        print("No results. Is the KB populated? (see code/rag_scripts/upload_file.py)")
        return
    for _, row in df.iterrows():
        print(f"[{row.get('relevance', 0):.3f}] {row.get('source')}")
        print(str(row.get("chunk_content", ""))[:300].strip())
        print()


if __name__ == "__main__":
    main()
