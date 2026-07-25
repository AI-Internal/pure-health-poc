"""Delete a previously-uploaded document from the knowledge base (all its chunks).

    python scripts/delete_file.py policy_faq.md
    python scripts/delete_file.py faq.txt policy.pdf   # multiple

Use scripts/list_files.py first to see the exact source names on file.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mdb.knowledge_base import delete_source


def main() -> None:
    sources = sys.argv[1:]
    if not sources:
        print("usage: python scripts/delete_file.py <source_file_name> [<source_file_name> ...]")
        print("(run scripts/list_files.py to see exact source names)")
        sys.exit(1)
    for source in sources:
        delete_source(source)


if __name__ == "__main__":
    main()
