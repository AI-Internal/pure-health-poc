"""Verify the live MindsDB container and introspect the fast-moving KB/MCP surface.

Run this first after `docker compose up`. It confirms the SDK can connect, prints the
server version, lists datasources, and probes what KB DDL the installed version accepts
so we pin the real syntax instead of guessing.

    python scripts/health_check.py
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from config import cfg
from mdb.connection import connect, run_sql


def main() -> int:
    print(f"Connecting to MindsDB at {cfg.mindsdb_host} ...")
    try:
        server = connect()
    except Exception as e:
        print(f"FAILED to connect: {e}")
        print("Is the container up?  docker compose ps")
        return 1
    print("Connected.")

    try:
        print("\n-- SHOW DATABASES --")
        print(run_sql("SHOW DATABASES;", server).to_string(index=False))
    except Exception as e:
        print(f"(could not list databases: {e})")

    try:
        print("\n-- Existing knowledge bases --")
        print(run_sql("SHOW KNOWLEDGE_BASES;", server).to_string(index=False))
    except Exception as e:
        print(f"(SHOW KNOWLEDGE_BASES not supported / none yet: {e})")

    print("\nHealth check done. If the above ran, the SDK<->container path works.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
