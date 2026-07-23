"""Attach the test MySQL/Postgres (from .env) as a MindsDB datasource, then peek at it.

    python scripts/connect_db.py                 # connect + list tables
    python scripts/connect_db.py --name mydb
    python scripts/connect_db.py --query "SELECT * FROM test_db.some_table LIMIT 5;"
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mdb.connection import run_sql
from mdb.datasources import connect_test_db, list_tables


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default="test_db")
    ap.add_argument("--query", help="run an ad-hoc SQL query after connecting")
    args = ap.parse_args()

    connect_test_db(args.name)
    print(f"\n-- tables in {args.name} --")
    try:
        print(list_tables(args.name).to_string(index=False))
    except Exception as e:
        print(f"(could not list tables: {e})")

    if args.query:
        print(f"\n-- query result --")
        print(run_sql(args.query).to_string(index=False))


if __name__ == "__main__":
    main()
