"""The five tools: name, disambiguating description, param schema, and MindsDB mapping.

Table/column names are PLACEHOLDERS (marked below) until the real Salesforce schema is
provided. `kind` tells the caller which MindsDB path a tool hits:
    'sql'        read query against structured tables
    'kb'         retrieval against the knowledge base (RAG)
    'sql_write'  write-back (INSERT) into a Salesforce-synced object

Descriptions are written to be maximally disambiguating for the LLM -- the #1 lever on
tool-selection accuracy. In particular, `check_policy_coverage` (structured yes/no from a
policy record) vs `search_policy_documents` (free-text explanation from policy wording) is
the pair most likely to be confused, so each description states when NOT to use it.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

from config import cfg

# --- PLACEHOLDER datasource + schema names (replace once Salesforce schema is known) ---
DS = "salesforce"                      # MindsDB datasource name for Salesforce
T_POLICY = f"{DS}.policies"            # PLACEHOLDER table
T_HOSPITAL = f"{DS}.hospitals"         # PLACEHOLDER table
T_APPT = f"{DS}.appointments"          # PLACEHOLDER table
T_ESCALATION = f"{DS}.escalations"     # PLACEHOLDER table


def _q(value: str) -> str:
    """Escape a single-quoted SQL string literal (basic; parameterize for production)."""
    return value.replace("'", "''")


@dataclass(frozen=True)
class Tool:
    name: str
    kind: str                       # 'sql' | 'kb' | 'sql_write'
    description: str
    parameters: dict                # JSON Schema for the LLM-facing params
    build: Callable[..., str]       # (**args) -> SQL string (or KB query text for kind='kb')
    required: list[str] = field(default_factory=list)


TOOLS: dict[str, Tool] = {}


def _register(tool: Tool) -> Tool:
    TOOLS[tool.name] = tool
    return tool


def get_tool(name: str) -> Tool:
    return TOOLS[name]


# --------------------------------------------------------------------------- #
# 1. check_policy_coverage  (structured lookup)
# --------------------------------------------------------------------------- #
_register(Tool(
    name="check_policy_coverage",
    kind="sql",
    description=(
        "Look up whether a SPECIFIC customer's policy covers a named procedure or "
        "condition, returning a structured yes/no plus limits/co-pay from their policy "
        "record. Use when the caller asks about THEIR OWN coverage (needs customer_id). "
        "Do NOT use for general 'what does the policy say about X' wording questions -- "
        "use search_policy_documents for those."
    ),
    parameters={
        "customer_id": {"type": "string", "description": "The caller's customer/policy id."},
        "procedure_or_condition": {"type": "string",
                                   "description": "Procedure or medical condition, e.g. 'knee surgery'."},
    },
    required=["customer_id", "procedure_or_condition"],
    # PLACEHOLDER columns: customer_id, procedure_name, is_covered, coverage_limit, copay
    build=lambda customer_id, procedure_or_condition: (
        f"SELECT procedure_name, is_covered, coverage_limit, copay "
        f"FROM {T_POLICY} "
        f"WHERE customer_id = '{_q(customer_id)}' "
        f"AND procedure_name ILIKE '%{_q(procedure_or_condition)}%';"
    ),
))

# --------------------------------------------------------------------------- #
# 2. search_policy_documents  (RAG / knowledge base)
# --------------------------------------------------------------------------- #
_register(Tool(
    name="search_policy_documents",
    kind="kb",
    description=(
        "Retrieve relevant passages from policy wording, FAQs, and procedure explanations "
        "to answer GENERAL or explanatory questions ('what is the waiting period for "
        "maternity?', 'how do I file a claim?'). Returns document snippets, not a customer "
        "record. Use when there is no specific customer_id or the question is about rules/"
        "definitions/process rather than one person's coverage status."
    ),
    parameters={
        "query": {"type": "string", "description": "The natural-language question to search for."},
    },
    required=["query"],
    # For kind='kb', build() returns the search text; the KB handles embedding + retrieval.
    build=lambda query: query,
))

# --------------------------------------------------------------------------- #
# 3. find_hospital  (structured lookup)
# --------------------------------------------------------------------------- #
_register(Tool(
    name="find_hospital",
    kind="sql",
    description=(
        "Find in-network hospitals near a location for a given plan/policy type. Returns "
        "hospital name, address, distance, and network status. Use for 'nearest hospital "
        "under my plan' / 'which hospitals accept my insurance'."
    ),
    parameters={
        "location": {"type": "string", "description": "City, area, or postal code."},
        "policy_type": {"type": "string", "description": "Plan/network type, if known."},
    },
    required=["location"],
    # PLACEHOLDER columns: name, address, city, network_type, is_in_network
    build=lambda location, policy_type=None: (
        f"SELECT name, address, network_type "
        f"FROM {T_HOSPITAL} "
        f"WHERE is_in_network = true "
        f"AND (city ILIKE '%{_q(location)}%' OR postal_code = '{_q(location)}')"
        + (f" AND network_type = '{_q(policy_type)}'" if policy_type else "")
        + " LIMIT 5;"
    ),
))

# --------------------------------------------------------------------------- #
# 4. book_appointment  (write-back)
# --------------------------------------------------------------------------- #
_register(Tool(
    name="book_appointment",
    kind="sql_write",
    description=(
        "Create an appointment record for a customer at a hospital at a given datetime. "
        "This WRITES to the system of record. Only call after the caller has confirmed the "
        "hospital and time."
    ),
    parameters={
        "customer_id": {"type": "string", "description": "The caller's customer id."},
        "hospital_id": {"type": "string", "description": "Target hospital id (from find_hospital)."},
        "datetime": {"type": "string", "description": "ISO 8601 appointment datetime."},
    },
    required=["customer_id", "hospital_id", "datetime"],
    # PLACEHOLDER columns
    build=lambda customer_id, hospital_id, datetime: (
        f"INSERT INTO {T_APPT} (customer_id, hospital_id, appointment_time, status) "
        f"VALUES ('{_q(customer_id)}', '{_q(hospital_id)}', '{_q(datetime)}', 'requested');"
    ),
))

# --------------------------------------------------------------------------- #
# 5. create_escalation  (write-back)
# --------------------------------------------------------------------------- #
_register(Tool(
    name="create_escalation",
    kind="sql_write",
    description=(
        "Open an escalation / callback ticket for a human agent. Use when the caller has a "
        "complaint, asks to speak to a person, or the request is outside the other tools' "
        "scope. This WRITES to the system of record."
    ),
    parameters={
        "customer_id": {"type": "string", "description": "The caller's customer id."},
        "reason": {"type": "string", "description": "Short summary of why escalation is needed."},
    },
    required=["customer_id", "reason"],
    # PLACEHOLDER columns
    build=lambda customer_id, reason: (
        f"INSERT INTO {T_ESCALATION} (customer_id, reason, status) "
        f"VALUES ('{_q(customer_id)}', '{_q(reason)}', 'open');"
    ),
))
