"""Connection helpers for MindsDB via the official Python SDK.

Everything else in `mdb` goes through `connect()` and `run_sql()` so we have a
single place to adjust for SDK version differences.
"""
from __future__ import annotations

import mindsdb_sdk
import pandas as pd

from config import cfg


def connect():
    """Return a connected MindsDB server object.

    The SDK's connect() signature has been stable: it takes the HTTP API URL.
    Auth (login/password) can be added here later if the server enables it.
    """
    return mindsdb_sdk.connect(cfg.mindsdb_host)


def get_project(server=None):
    """Return the working project (defaults to the `mindsdb` project)."""
    server = server or connect()
    return server.get_project(cfg.mindsdb_project)


def run_sql(sql: str, server=None) -> pd.DataFrame:
    """Execute arbitrary SQL against MindsDB and return a DataFrame.

    Works for SELECTs (returns rows) and DDL/DML (returns an empty frame).
    This is the primitive the rest of the framework builds on, because the
    KB / MCP surface is evolving faster than the SDK's typed wrappers.
    """
    project = get_project(server)
    result = project.query(sql).fetch()
    # Successful DDL returns an empty/None result; real errors propagate (do NOT swallow).
    return result if result is not None else pd.DataFrame()
