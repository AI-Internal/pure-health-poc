"""Knowledge Base pipeline: create -> upload files (chunk/embed/store) -> query.

Design notes
------------
* Chunking + embedding happen ONCE, server-side, at ingestion time (when rows are
  inserted into the KB). The user's live query text is embedded per-request only for
  similarity search -- we never re-embed the source docs on a query.
* We hand MindsDB whole documents (one row per file/section) and let the KB chunk
  them according to the KB's configured chunk size/overlap. We do NOT chunk on the
  client. That keeps a single source of truth for chunking (the KB definition).
* CREATE is issued as SQL (inline `embedding_model` JSON) rather than via the SDK's
  typed create(), because the KB DDL surface is evolving faster than the SDK wrapper.
"""
from __future__ import annotations

import json
from pathlib import Path

import pandas as pd

from config import cfg
from mdb.connection import connect, run_sql


# --------------------------------------------------------------------------- #
# Create
# --------------------------------------------------------------------------- #
def create_kb(name: str | None = None, *, if_not_exists: bool = True,
              enable_chunking: bool = True) -> None:
    """Create the knowledge base.

    content_columns  -> text that gets chunked + embedded
    metadata_columns -> stored alongside for fast pre-filtering (source file, doc type...)
    id_column        -> stable row id so re-ingestion can upsert instead of duplicate

    `enable_chunking` appends the `preprocessing` clause. The nested shape below is verified
    against the installed MindsDB 26.1.0 source (PreprocessingConfig / TextChunkingConfig):
    type='text_chunking', with chunk_size/chunk_overlap. Defaults there are 1000/200, same
    as our .env. Set enable_chunking=False to fall back to MindsDB's implicit defaults.
    """
    name = name or cfg.kb_name
    exists = "IF NOT EXISTS " if if_not_exists else ""

    clauses = [
        f"embedding_model = {json.dumps(cfg.embedding_spec())}",
        "content_columns = ['content']",
        "metadata_columns = ['source', 'doc_type']",
        "id_column = 'id'",
    ]
    rerank = cfg.reranking_spec()
    if rerank:
        clauses.append(f"reranking_model = {json.dumps(rerank)}")
    if enable_chunking:
        preprocessing = {
            "type": "text_chunking",
            "text_chunking_config": {
                "chunk_size": cfg.chunk_size,
                "chunk_overlap": cfg.chunk_overlap,
            },
        }
        clauses.append(f"preprocessing = {json.dumps(preprocessing)}")

    sql = f"CREATE KNOWLEDGE_BASE {exists}{cfg.mindsdb_project}.{name}\nUSING\n    " + ",\n    ".join(clauses) + ";"
    print("[create_kb] executing:\n" + sql)
    run_sql(sql)
    print(f"[create_kb] knowledge base '{name}' ready.")


def drop_kb(name: str | None = None) -> None:
    name = name or cfg.kb_name
    run_sql(f"DROP KNOWLEDGE_BASE IF EXISTS {cfg.mindsdb_project}.{name};")
    print(f"[drop_kb] dropped '{name}'.")


# --------------------------------------------------------------------------- #
# File loading -> DataFrame (one row per document/section; MindsDB chunks it)
# --------------------------------------------------------------------------- #
def load_file_to_df(path: str | Path) -> pd.DataFrame:
    """Read a file into a DataFrame with columns: id, content, source, doc_type.

    Supported: .csv, .txt, .md, .pdf. Extend as needed.
    """
    path = Path(path)
    suffix = path.suffix.lower()

    if suffix == ".csv":
        raw = pd.read_csv(path)
        # If the CSV already has a 'content' column, keep its rows; else concat all cols.
        if "content" not in raw.columns:
            raw["content"] = raw.astype(str).agg(" | ".join, axis=1)
        df = raw[["content"]].copy()
    elif suffix in {".txt", ".md"}:
        text = path.read_text(encoding="utf-8", errors="ignore")
        df = pd.DataFrame({"content": [text]})
    elif suffix == ".pdf":
        df = pd.DataFrame({"content": _extract_pdf_pages(path)})
    else:
        raise ValueError(f"Unsupported file type: {suffix}")

    df = df[df["content"].astype(str).str.strip() != ""].reset_index(drop=True)
    df["source"] = path.name
    df["doc_type"] = suffix.lstrip(".")
    df["id"] = [f"{path.stem}-{i}" for i in range(len(df))]
    return df[["id", "content", "source", "doc_type"]]


def _extract_pdf_pages(path: Path) -> list[str]:
    """One row per PDF page. MindsDB chunks each page further at ingestion."""
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    return [(page.extract_text() or "") for page in reader.pages]


# --------------------------------------------------------------------------- #
# Upload  (insert -> server-side chunk + embed + store)
# --------------------------------------------------------------------------- #
def get_kb(name: str | None = None, server=None):
    """Fetch the KB handle, tolerating project-level vs server-level SDK layouts."""
    name = name or cfg.kb_name
    server = server or connect()
    for holder in (server.get_project(cfg.mindsdb_project), server):
        kbs = getattr(holder, "knowledge_bases", None)
        if kbs is None:
            continue
        try:
            return kbs.get(name)
        except Exception:
            continue
    raise RuntimeError(f"Knowledge base '{name}' not found. Run create_kb() first.")


def upload_file(path: str | Path, name: str | None = None) -> int:
    """Load a file and insert it into the KB. Returns the number of source rows sent.

    Chunking + embedding are performed by MindsDB on insert -- not here.
    """
    df = load_file_to_df(path)
    if df.empty:
        print(f"[upload_file] {path}: no extractable text, skipped.")
        return 0
    kb = get_kb(name)
    kb.insert(df)
    print(f"[upload_file] inserted {len(df)} row(s) from '{Path(path).name}' "
          f"into '{name or cfg.kb_name}' (chunked + embedded server-side).")
    return len(df)


# --------------------------------------------------------------------------- #
# List / delete
# --------------------------------------------------------------------------- #
def list_sources(name: str | None = None) -> pd.DataFrame:
    """One row per currently-ingested source file, with its chunk count.

    Aggregated client-side in pandas rather than via SQL GROUP BY -- KB query support for
    aggregates isn't guaranteed, but plain SELECT (see upload_file's id/chunk_id/source
    columns) is what we've verified works.
    """
    kb_name = name or cfg.kb_name
    df = run_sql(f"SELECT source FROM {kb_name};")
    if df.empty:
        return pd.DataFrame(columns=["source", "chunks"])
    return df.groupby("source").size().reset_index(name="chunks").sort_values("source").reset_index(drop=True)


def delete_source(source: str, name: str | None = None) -> None:
    """Delete every chunk belonging to one previously-uploaded file (matched by its
    original filename, e.g. 'policy_faq.md' -- the same name upload_file() stored it under)."""
    kb_name = name or cfg.kb_name
    safe = source.replace("'", "''")
    run_sql(f"DELETE FROM {kb_name} WHERE source = '{safe}';")
    print(f"[delete_source] deleted all chunks for '{source}' from '{kb_name}'.")


# --------------------------------------------------------------------------- #
# Query (retrieval)
# --------------------------------------------------------------------------- #
def query_kb(text: str, limit: int = 5, name: str | None = None) -> pd.DataFrame:
    """Semantic search over the KB. Only `text` is embedded, at query time."""
    kb = get_kb(name)
    return kb.find(text, limit=limit).fetch()
