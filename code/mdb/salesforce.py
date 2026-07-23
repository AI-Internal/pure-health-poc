"""Direct Salesforce connector using the OAuth client-credentials flow.

MindsDB's built-in Salesforce handler only supports the username-password flow, which this
org blocks. The client-credentials flow (app identity, no user) works against the org's My
Domain, so we query Salesforce's REST/SOQL API directly here and feed results into the
agent's NL->SQL tool. Everything else (KB retrieval, routing, voice) still goes via MindsDB.
"""
from __future__ import annotations

import requests

from config import cfg

_API = "v60.0"
_state: dict = {"token": None, "instance": None}
_schema_cache: str | None = None

# Salesforce system/audit fields we hide from the LLM to keep SOQL clean and relevant.
_SKIP_FIELDS = {
    "IsDeleted", "OwnerId", "CreatedById", "LastModifiedById", "SystemModstamp",
    "LastViewedDate", "LastReferencedDate", "CreatedDate", "LastModifiedDate",
}


def _auth() -> tuple[str, str]:
    host = cfg.sf_instance_url.rstrip("/")
    r = requests.post(
        host + "/services/oauth2/token",
        data={"grant_type": "client_credentials",
              "client_id": cfg.sf_client_id, "client_secret": cfg.sf_client_secret},
        timeout=25,
    )
    r.raise_for_status()
    j = r.json()
    _state["token"], _state["instance"] = j["access_token"], j["instance_url"].rstrip("/")
    return _state["token"], _state["instance"]


def _session() -> tuple[str, str]:
    if not _state["token"]:
        _auth()
    return _state["token"], _state["instance"]


def query(soql: str) -> list[dict]:
    """Run a SOQL query, refreshing the token once on 401. Returns records without metadata."""
    tok, inst = _session()
    def _do(tok, inst):
        return requests.get(inst + f"/services/data/{_API}/query/",
                            headers={"Authorization": "Bearer " + tok},
                            params={"q": soql}, timeout=30)
    r = _do(tok, inst)
    if r.status_code == 401:
        tok, inst = _auth()
        r = _do(tok, inst)
    r.raise_for_status()
    recs = r.json().get("records", [])
    return [{k: v for k, v in rec.items() if k != "attributes"} for rec in recs]


def schema() -> str:
    """Discover queryable custom objects + their business fields (cached), for SOQL generation."""
    global _schema_cache
    if _schema_cache is not None:
        return _schema_cache
    tok, inst = _session()
    H = {"Authorization": "Bearer " + tok}
    objs = requests.get(inst + f"/services/data/{_API}/sobjects/", headers=H, timeout=20).json()["sobjects"]
    custom = [o["name"] for o in objs if o["name"].endswith("__c") and o.get("queryable")]
    lines = []
    for name in custom:
        d = requests.get(inst + f"/services/data/{_API}/sobjects/{name}/describe/", headers=H, timeout=20).json()
        fields = [f["name"] for f in d["fields"] if f["name"] not in _SKIP_FIELDS]
        lines.append(f"{name}: {', '.join(fields)}")
    _schema_cache = "\n".join(lines)
    return _schema_cache
