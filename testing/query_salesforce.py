"""Test the Salesforce connection directly, bypassing tool routing / NL-to-SOQL.

    python testing/query_salesforce.py                          # show discovered schema
    python testing/query_salesforce.py --soql "SELECT Id, Name FROM Clients__c LIMIT 5"
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "code"))

from mdb import salesforce as sf  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--soql", help="Run this raw SOQL query instead of showing the schema.")
    args = ap.parse_args()

    if args.soql:
        rows = sf.query(args.soql)
        if not rows:
            print("No rows returned.")
        for r in rows:
            print(r)
        return

    print("Connecting to Salesforce and discovering schema...\n")
    print(sf.schema())


if __name__ == "__main__":
    main()
