"""Connect external databases into MindsDB as federated data sources.

Before Salesforce is available, use connect_test_db() to attach a local
MySQL/Postgres so NL->SQL / SQL tools can be exercised end-to-end. Later,
the Salesforce connection replaces it -- the tool query logic stays the same,
only the datasource name and table/column names change.
"""
from __future__ import annotations

from config import cfg
from mdb.connection import run_sql


# Minimal required params per engine. MindsDB uses the same CREATE DATABASE form
# for both; only the `engine` and connection args differ.
def connect_database(name: str, engine: str, params: dict) -> None:
    """CREATE DATABASE <name> WITH ENGINE=<engine>, PARAMETERS={...}."""
    import json

    sql = (
        f"CREATE DATABASE IF NOT EXISTS {name}\n"
        f"WITH ENGINE = '{engine}',\n"
        f"PARAMETERS = {json.dumps(params)};"
    )
    print(f"[connect_database] executing:\n{sql}")
    run_sql(sql)
    print(f"[connect_database] '{name}' connected via {engine}.")


def connect_test_db(name: str = "test_db") -> None:
    """Attach the MySQL/Postgres defined in .env as a MindsDB datasource."""
    params = {
        "host": cfg.test_db_host,
        "port": int(cfg.test_db_port),
        "database": cfg.test_db_name,
        "user": cfg.test_db_user,
        "password": cfg.test_db_password,
    }
    connect_database(name, cfg.test_db_engine, params)


def connect_salesforce(name: str | None = None) -> None:
    """Attach Salesforce (from .env) as a MindsDB datasource via the connected-app OAuth flow."""
    name = name or cfg.salesforce_datasource
    params = {
        "username": cfg.sf_username,
        # Salesforce username-password OAuth needs password + security token.
        "password": cfg.sf_password + cfg.sf_security_token,
        "client_id": cfg.sf_client_id,
        "client_secret": cfg.sf_client_secret,
        "is_sandbox": cfg.sf_is_sandbox,
    }
    connect_database(name, "salesforce", params)


def list_databases():
    """Show datasources MindsDB currently knows about (mirrors MCP's list_databases)."""
    return run_sql("SHOW DATABASES;")


def list_tables(database: str):
    return run_sql(f"SHOW TABLES FROM {database};")


def drop_database(name: str) -> None:
    run_sql(f"DROP DATABASE IF EXISTS {name};")
    print(f"[drop_database] dropped '{name}'.")
