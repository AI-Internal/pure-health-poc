"""Central configuration, loaded from environment / .env.

Import `cfg` anywhere: `from config import cfg`.
Nothing else in the codebase should read os.environ directly.
"""
from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv import load_dotenv

load_dotenv()


def _get(key: str, default: str = "") -> str:
    return os.environ.get(key, default).strip()


@dataclass(frozen=True)
class Config:
    # MindsDB connection
    mindsdb_host: str = _get("MINDSDB_HOST", "http://127.0.0.1:47334")
    mindsdb_project: str = _get("MINDSDB_PROJECT", "mindsdb")

    # MCP
    mcp_sse_url: str = _get("MCP_SSE_URL", "http://127.0.0.1:47337/sse")
    mcp_access_token: str = _get("MCP_ACCESS_TOKEN")

    # Embeddings
    embedding_provider: str = _get("EMBEDDING_PROVIDER", "openai")
    embedding_model: str = _get("EMBEDDING_MODEL", "text-embedding-3-small")
    embedding_base_url: str = _get("EMBEDDING_BASE_URL")
    openai_api_key: str = _get("OPENAI_API_KEY")

    # Reranking (optional)
    reranking_provider: str = _get("RERANKING_PROVIDER")
    reranking_model: str = _get("RERANKING_MODEL")

    # Agent LLM (router: tool selection + answer generation).
    # 'groq' (cloud, fast/reliable tool-calling), 'ollama' (local, private, less reliable
    # tool-calling with small models), or 'deepseek' (cloud, OpenAI-compatible) -- one
    # switch, no code changes needed.
    agent_llm_provider: str = _get("AGENT_LLM_PROVIDER", "groq")

    groq_api_key: str = _get("GROQ_API_KEY")
    groq_base_url: str = _get("GROQ_BASE_URL", "https://api.groq.com/openai/v1")
    groq_model: str = _get("GROQ_MODEL", "llama-3.3-70b-versatile")

    ollama_agent_base_url: str = _get("OLLAMA_AGENT_BASE_URL", "http://127.0.0.1:11434/v1")
    ollama_agent_model: str = _get("OLLAMA_AGENT_MODEL", "llama3.1:8b")

    deepseek_api_key: str = _get("DEEPSEEK_API_KEY")
    deepseek_base_url: str = _get("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
    # NOTE: this endpoint's models (deepseek-v4-flash/deepseek-v4-pro) default to "thinking
    # mode", which rejects tool_choice="required" and leaks tool-call scratch tokens into
    # streamed content -- explicitly disabled per-request via extra_body, see _extra_body()
    # in mdb/agent.py. tool_choice="required" is used for every provider as a result.
    deepseek_model: str = _get("DEEPSEEK_MODEL", "deepseek-v4-flash")

    kb_top_k: int = int(_get("KB_TOP_K", "4") or "4")

    # Knowledge base
    kb_name: str = _get("KB_NAME", "insurance_docs_kb")
    chunk_size: int = int(_get("CHUNK_SIZE", "1000") or "1000")
    chunk_overlap: int = int(_get("CHUNK_OVERLAP", "200") or "200")

    # Test database
    test_db_engine: str = _get("TEST_DB_ENGINE", "postgres")
    test_db_host: str = _get("TEST_DB_HOST", "host.docker.internal")
    test_db_port: str = _get("TEST_DB_PORT", "5432")
    test_db_name: str = _get("TEST_DB_NAME")
    test_db_user: str = _get("TEST_DB_USER")
    test_db_password: str = _get("TEST_DB_PASSWORD")

    # Salesforce (connected-app OAuth username-password flow)
    sf_username: str = _get("SF_USERNAME")
    sf_password: str = _get("SF_PASSWORD")
    sf_security_token: str = _get("SF_SECURITY_TOKEN")   # appended to password automatically
    sf_client_id: str = _get("SF_CLIENT_ID")
    sf_client_secret: str = _get("SF_CLIENT_SECRET")
    sf_is_sandbox: bool = _get("SF_IS_SANDBOX", "false").lower() in ("1", "true", "yes")
    sf_instance_url: str = _get("SF_INSTANCE_URL")   # My Domain host for client-credentials flow
    salesforce_datasource: str = _get("SALESFORCE_DATASOURCE", "salesforce_datasource")
    salesforce_tables: str = _get("SALESFORCE_TABLES")

    # NL->SQL backend for query_structured_data: 'mindsdb' (SQL over test_db) or
    # 'salesforce' (SOQL over the direct client-credentials connector).
    sql_backend: str = _get("SQL_BACKEND", "mindsdb")

    # Which datasource the NL->SQL tool queries. test_db now; swap to salesforce_datasource
    # once Salesforce auth works (one line, no code change).
    sql_datasource: str = _get("SQL_DATASOURCE", "test_db")

    def agent_model(self) -> str:
        """Model name for the active agent_llm_provider."""
        if self.agent_llm_provider == "ollama":
            return self.ollama_agent_model
        if self.agent_llm_provider == "deepseek":
            return self.deepseek_model
        return self.groq_model

    def embedding_spec(self) -> dict:
        """JSON spec MindsDB expects for `embedding_model`."""
        spec = {"provider": self.embedding_provider, "model_name": self.embedding_model}
        if self.embedding_provider == "openai" and self.openai_api_key:
            spec["api_key"] = self.openai_api_key
        elif self.embedding_provider == "ollama":
            # MindsDB's ollama provider drives the OpenAI client against Ollama's
            # OpenAI-compatible endpoint, so base_url is required (api_key is unused).
            spec["base_url"] = self.embedding_base_url or "http://127.0.0.1:11434/v1"
        return spec

    def reranking_spec(self) -> dict | None:
        if not self.reranking_provider or not self.reranking_model:
            return None
        spec = {"provider": self.reranking_provider, "model_name": self.reranking_model}
        if self.reranking_provider == "openai" and self.openai_api_key:
            spec["api_key"] = self.openai_api_key
        return spec


cfg = Config()
