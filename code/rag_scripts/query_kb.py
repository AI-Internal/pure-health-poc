"""Semantic search over the knowledge base (RAG retrieval).

    python scripts/query_kb.py "what is the waiting period for maternity cover?"
    python scripts/query_kb.py "how do I file a claim?" --limit 3
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mdb.knowledge_base import query_kb


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("query", help="natural-language search text")
    ap.add_argument("--limit", type=int, default=5)
    args = ap.parse_args()

    df = query_kb(args.query, limit=args.limit)
    if df.empty:
        print("No results. Is the KB populated? (scripts/upload_file.py)")
        return
    print(df.to_string(index=False))


if __name__ == "__main__":
    main()
