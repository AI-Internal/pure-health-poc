"""Upload a file into the knowledge base (chunk + embed + store server-side).

    python scripts/upload_file.py data/sample_policy.pdf
    python scripts/upload_file.py data/faq.txt data/policy.pdf   # multiple
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mdb.knowledge_base import upload_file


def main() -> None:
    paths = sys.argv[1:]
    if not paths:
        print("usage: python scripts/upload_file.py <file> [<file> ...]")
        sys.exit(1)
    total = 0
    for p in paths:
        total += upload_file(p)
    print(f"\nDone. {total} source row(s) ingested (each chunked + embedded by MindsDB).")


if __name__ == "__main__":
    main()
