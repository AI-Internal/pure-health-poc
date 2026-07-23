"""LLM-facing tool contract (Phase 2, task 3).

IMPORTANT ARCHITECTURE NOTE
---------------------------
MindsDB's *native* MCP server exposes only two generic tools to clients:
  - query(sql)        run SQL against the federated layer (tables + KBs)
  - list_databases()  list connected data sources

It does NOT register arbitrary named tools like `check_policy_coverage`. So the five
semantic tools below are a *design contract*, realized in one of two ways (decision pending):

  (A) Thin MCP wrapper: a small MCP server exposes these 5 names and each maps to a
      MindsDB SQL/KB call below. Best for clean LLM tool-selection. (User wanted to avoid
      a custom bridge -- revisit this trade-off.)
  (B) Native MCP `query` tool: the LLM emits SQL directly; "tool selection" becomes
      "which SQL to write" (SELECT ... FROM table  vs  SELECT ... FROM kb). The SQL
      builders below then serve as templates / few-shot examples for the LLM.

Either way, the builders here are the single source of truth for what each intent maps
to, and the test set (tests/tool_selection_cases.py) validates selection accuracy.
"""
from mdb.tools.registry import TOOLS, get_tool  # noqa: F401
