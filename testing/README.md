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
upload file:
python rag_scripts/upload_file.py /path/to/your/document.pdf