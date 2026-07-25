"""List currently uploaded documents in the knowledge base.

    python scripts/list_files.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mdb.knowledge_base import list_sources


def main() -> None:
    df = list_sources()
    if df.empty:
        print("No documents uploaded yet. (scripts/upload_file.py)")
        return
    print(df.to_string(index=False))


if __name__ == "__main__":
    main()
