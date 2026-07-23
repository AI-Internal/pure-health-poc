"""Create the knowledge base defined in .env.

    python scripts/create_kb.py
    python scripts/create_kb.py --drop      # drop then recreate (full rebuild)
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from config import cfg
from mdb.knowledge_base import create_kb, drop_kb


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--drop", action="store_true", help="drop the KB before creating")
    ap.add_argument("--no-chunking", action="store_true",
                    help="disable the text-chunking preprocessing clause (use MindsDB defaults)")
    args = ap.parse_args()

    if not cfg.openai_api_key and cfg.embedding_provider == "openai":
        print("WARNING: EMBEDDING_PROVIDER=openai but OPENAI_API_KEY is empty in .env.")
    if args.drop:
        drop_kb()
    create_kb(enable_chunking=not args.no_chunking)


if __name__ == "__main__":
    main()
