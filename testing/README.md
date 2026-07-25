# Testing (RAG + Salesforce)

Standalone text-based scripts for testing the MindsDB/RAG and Salesforce integration
without touching the voice app. Safe to run alongside the live server — everything here
is read-only against Salesforce and the knowledge base.

Uses the same `code/.env` config the running app uses (Ollama embeddings, Groq router,
Salesforce credentials). Requires the app's venv (`../.venv`) and MindsDB
(`docker compose -f docker-compose.mindsdb.yml up -d`) to be up.

```bash
source ../.venv/bin/activate   # from this testing/ directory

python chat.py                 # interactive: full agent (tool routing + RAG + Salesforce)
python query_kb.py "how do I file a claim?"              # RAG only, bypasses tool routing
python query_salesforce.py                               # show discovered Salesforce schema
python query_salesforce.py --soql "SELECT Id, Name FROM Clients__c LIMIT 5"
```
To upload file:
python rag_scripts/upload_file.py /path/to/your/document.pdf

Delete a previously-uploaded document from the knowledge base (all its chunks).
python rag_scripts/delete_file.py policy_faq.md
python rag_scripts/delete_file.py faq.txt policy.pdf   # multiple

List currently uploaded documents in the knowledge base.
python rag_scripts/list_files.py




SQL
To view what's uploaded:
-- one row per source file
SELECT DISTINCT source FROM insurance_docs_kb;

-- full detail: every chunk, with its id
SELECT id, chunk_id, source FROM insurance_docs_kb;
Run this via mdb.connection.run_sql() in Python (same pattern as rag_scripts/health_check.py), or paste it straight into MindsDB's own SQL editor at http://127.0.0.1:47334 (cfg.mindsdb_host) if you'd rather browse visually.


To delete a document:
-- removes every chunk belonging to that file (source is a metadata column, so it's filterable)
DELETE FROM insurance_docs_kb WHERE source = 'policy_faq.md';