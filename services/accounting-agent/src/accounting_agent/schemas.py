from typing import Literal

from atomic_agents import BaseIOSchema
from pydantic import Field


class FieldEvidence(BaseIOSchema):
    """Document evidence supporting one extracted accounting field."""

    field_name: str = Field(..., description="Canonical snake_case accounting field name.")
    value: str = Field(..., description="Candidate value represented as text without secret metadata.")
    source_label: str = Field(..., description="Human-readable source page or section label.")
    confidence: float = Field(..., ge=0, le=1, description="Evidence confidence from zero to one.")


class TransactionCandidate(BaseIOSchema):
    """Read-only bank transaction candidate available for document matching."""

    transaction_id: str = Field(..., description="Opaque transaction identifier.")
    amount_minor: int = Field(..., description="Signed transaction amount in minor currency units.")
    currency: str = Field(..., min_length=3, max_length=3, description="ISO 4217 currency code.")
    booking_date: str = Field(..., description="ISO-8601 booking date.")
    reference: str | None = Field(default=None, description="Optional bank reference.")


class TaxReadiness(BaseIOSchema):
    """Deterministic tax-period readiness calculated by Auto-invoice."""

    period: str = Field(..., description="Canonical tax period in YYYY-MM or YYYY-MM/YYYY-MM form.")
    ready: bool = Field(..., description="Whether deterministic checks allow export.")
    blocking_reasons: list[str] = Field(default_factory=list, description="Deterministic blocking reason codes.")


class AccountingProposalInput(BaseIOSchema):
    """Minimal read-only context for producing an accounting proposal."""

    request_id: str = Field(..., description="Opaque request identifier used only for telemetry correlation.")
    document_id: str | None = Field(default=None, description="Optional opaque document identifier.")
    evidence: list[FieldEvidence] = Field(default_factory=list, description="Extracted document evidence.")
    transaction_candidates: list[TransactionCandidate] = Field(
        default_factory=list, description="Deterministically prefiltered transaction candidates."
    )
    missing_document_hints: list[str] = Field(
        default_factory=list, description="Non-sensitive hints about missing source documents."
    )
    tax_readiness: TaxReadiness | None = Field(default=None, description="Deterministic readiness snapshot.")
    income_minor: int = Field(default=0, description="Approved income total in minor units.")
    expense_minor: int = Field(default=0, description="Approved expense total in minor units.")


class ProposedField(BaseIOSchema):
    """One advisory field value backed by explicit evidence."""

    field_name: str = Field(..., description="Canonical snake_case field name.")
    proposed_value: str = Field(..., description="Proposed value; it is never applied automatically.")
    evidence_labels: list[str] = Field(..., description="Labels of evidence that supports this proposal.")
    confidence: float = Field(..., ge=0, le=1, description="Proposal confidence from zero to one.")


class ProposedAction(BaseIOSchema):
    """A user-confirmable accounting action suggestion."""

    action: Literal["review_field", "match_transaction", "request_document", "review_period"] = Field(
        ..., description="Closed action code; no action writes data by itself."
    )
    target_id: str | None = Field(default=None, description="Optional opaque target identifier.")
    explanation: str = Field(..., description="Concise Hebrew explanation shown to the user.")
    confidence: float = Field(..., ge=0, le=1, description="Action confidence from zero to one.")


class AccountingProposal(BaseIOSchema):
    """Advisory result that requires deterministic validation and user approval."""

    status: Literal["proposal", "needs_input", "typed_failure"] = Field(..., description="Proposal outcome.")
    summary_he: str = Field(..., description="Short Hebrew summary without sensitive raw payloads.")
    proposed_fields: list[ProposedField] = Field(default_factory=list, description="Evidence-backed field suggestions.")
    conflicts: list[str] = Field(default_factory=list, description="Conflicts requiring human review.")
    proposed_actions: list[ProposedAction] = Field(default_factory=list, description="Actions requiring user confirmation.")
    error_code: str | None = Field(default=None, description="Stable failure code when status is typed_failure.")


class CriticResult(BaseIOSchema):
    """Deterministic safety review of an advisory proposal."""

    accepted: bool = Field(..., description="Whether the proposal respects advisory-only constraints.")
    reasons: list[str] = Field(default_factory=list, description="Stable rejection reason codes.")
