from accounting_agent.schemas import FieldEvidence, TaxReadiness, TransactionCandidate
from accounting_agent.tools import (
    DocumentEvidenceTool,
    EvidenceQuery,
    EvidenceToolConfig,
    MatchQuery,
    MatchToolConfig,
    ReadinessQuery,
    ReadinessToolConfig,
    TaxReadinessTool,
    TransactionMatchTool,
    MissingDocumentsConfig,
    MissingDocumentsQuery,
    MissingDocumentsTool,
    FinancialSummaryConfig,
    FinancialSummaryQuery,
    FinancialSummaryTool,
)
from accounting_agent.critic import review_proposal
from accounting_agent.schemas import AccountingProposal, ProposedField


def test_evidence_tool_returns_typed_not_found() -> None:
    tool = DocumentEvidenceTool(EvidenceToolConfig(evidence=[]))
    result = tool.run(EvidenceQuery(field_name="total_amount"))
    assert result.status == "not_found"
    assert result.items == []


def test_match_tool_only_returns_exact_minor_units_and_currency() -> None:
    candidate = TransactionCandidate(
        transaction_id="tx-1", amount_minor=-12345, currency="ILS", booking_date="2026-07-01"
    )
    tool = TransactionMatchTool(MatchToolConfig(candidates=[candidate]))
    result = tool.run(MatchQuery(amount_minor=12345, currency="ILS"))
    assert result.status == "ok"
    assert result.candidates == [candidate]


def test_readiness_tool_does_not_recalculate_tax_rules() -> None:
    readiness = TaxReadiness(period="2026-07/2026-08", ready=False, blocking_reasons=["missing_original"])
    tool = TaxReadinessTool(ReadinessToolConfig(readiness=readiness))
    result = tool.run(ReadinessQuery(period="2026-07/2026-08"))
    assert result.readiness == readiness


def test_schema_rejects_confidence_outside_range() -> None:
    try:
        FieldEvidence(field_name="total", value="1", source_label="page-1", confidence=2)
    except ValueError:
        return
    raise AssertionError("invalid confidence was accepted")


def test_missing_documents_and_summary_tools_are_read_only() -> None:
    missing = MissingDocumentsTool(MissingDocumentsConfig(hints=["missing_receipt"]))
    assert missing.run(MissingDocumentsQuery(limit=1)).hints == ["missing_receipt"]
    summary = FinancialSummaryTool(FinancialSummaryConfig(income_minor=1000, expense_minor=400))
    result = summary.run(FinancialSummaryQuery(currency="ILS"))
    assert result.balance_minor == 600


def test_critic_rejects_field_without_evidence() -> None:
    proposal = AccountingProposal(
        status="proposal",
        summary_he="הצעה לבדיקה",
        proposed_fields=[
            ProposedField(field_name="total", proposed_value="10", evidence_labels=[], confidence=0.5)
        ],
    )
    result = review_proposal(proposal)
    assert result.accepted is False
    assert "field_without_evidence" in result.reasons
