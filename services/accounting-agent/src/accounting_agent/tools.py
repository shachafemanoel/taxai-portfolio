from typing import Literal

from atomic_agents import BaseIOSchema, BaseTool, BaseToolConfig
from pydantic import Field

from .schemas import FieldEvidence, TaxReadiness, TransactionCandidate


class EvidenceToolConfig(BaseToolConfig):
    """Per-request immutable evidence configuration."""

    evidence: list[FieldEvidence] = Field(default_factory=list, description="Document evidence available to the tool.")


class EvidenceQuery(BaseIOSchema):
    """Query for evidence supporting a canonical field."""

    field_name: str = Field(..., description="Canonical snake_case field name.")


class EvidenceResult(BaseIOSchema):
    """Evidence query result or typed failure."""

    status: Literal["ok", "not_found", "error"] = Field(..., description="Typed outcome.")
    items: list[FieldEvidence] = Field(default_factory=list, description="Matching evidence items.")
    error: str | None = Field(default=None, description="Failure reason when status is error.")


class DocumentEvidenceTool(BaseTool[EvidenceQuery, EvidenceResult]):
    """Read evidence for one document field without mutating accounting data."""

    def __init__(self, config: EvidenceToolConfig):
        super().__init__(config)

    def run(self, params: EvidenceQuery) -> EvidenceResult:
        try:
            items = [item for item in self.config.evidence if item.field_name == params.field_name]
            return EvidenceResult(status="ok" if items else "not_found", items=items)
        except (AttributeError, TypeError) as error:
            return EvidenceResult(status="error", error=type(error).__name__)


class MatchToolConfig(BaseToolConfig):
    """Per-request immutable transaction candidates."""

    candidates: list[TransactionCandidate] = Field(
        default_factory=list, description="Deterministically prefiltered candidates."
    )


class MatchQuery(BaseIOSchema):
    """Query for transaction candidates matching an amount and currency."""

    amount_minor: int = Field(..., description="Absolute document total in minor units.")
    currency: str = Field(..., min_length=3, max_length=3, description="ISO 4217 currency code.")


class MatchResult(BaseIOSchema):
    """Candidate lookup result or typed failure."""

    status: Literal["ok", "not_found", "error"] = Field(..., description="Typed outcome.")
    candidates: list[TransactionCandidate] = Field(default_factory=list, description="Matching candidates.")
    error: str | None = Field(default=None, description="Failure reason when status is error.")


class TransactionMatchTool(BaseTool[MatchQuery, MatchResult]):
    """Find prefiltered transaction candidates without creating a match."""

    def __init__(self, config: MatchToolConfig):
        super().__init__(config)

    def run(self, params: MatchQuery) -> MatchResult:
        try:
            candidates = [
                item for item in self.config.candidates
                if abs(item.amount_minor) == abs(params.amount_minor) and item.currency == params.currency
            ]
            return MatchResult(status="ok" if candidates else "not_found", candidates=candidates)
        except (AttributeError, TypeError) as error:
            return MatchResult(status="error", error=type(error).__name__)


class ReadinessToolConfig(BaseToolConfig):
    """Per-request deterministic tax readiness configuration."""

    readiness: TaxReadiness | None = Field(default=None, description="Readiness calculated by TypeScript tax rules.")


class ReadinessQuery(BaseIOSchema):
    """Query for tax-period readiness."""

    period: str = Field(..., description="Canonical tax period.")


class ReadinessResult(BaseIOSchema):
    """Tax-period readiness result or typed failure."""

    status: Literal["ok", "not_found", "error"] = Field(..., description="Typed outcome.")
    readiness: TaxReadiness | None = Field(default=None, description="Deterministic readiness snapshot.")
    error: str | None = Field(default=None, description="Failure reason when status is error.")


class TaxReadinessTool(BaseTool[ReadinessQuery, ReadinessResult]):
    """Read deterministic readiness without changing a tax period."""

    def __init__(self, config: ReadinessToolConfig):
        super().__init__(config)

    def run(self, params: ReadinessQuery) -> ReadinessResult:
        try:
            readiness = self.config.readiness
            if readiness is None or readiness.period != params.period:
                return ReadinessResult(status="not_found")
            return ReadinessResult(status="ok", readiness=readiness)
        except (AttributeError, TypeError) as error:
            return ReadinessResult(status="error", error=type(error).__name__)


class MissingDocumentsConfig(BaseToolConfig):
    """Per-request missing-document hints."""

    hints: list[str] = Field(default_factory=list, description="Non-sensitive missing-document hints.")


class MissingDocumentsQuery(BaseIOSchema):
    """Request the currently known missing-document hints."""

    limit: int = Field(default=20, ge=1, le=50, description="Maximum hints to return.")


class MissingDocumentsResult(BaseIOSchema):
    """Missing-document lookup result or typed failure."""

    status: Literal["ok", "not_found", "error"] = Field(..., description="Typed outcome.")
    hints: list[str] = Field(default_factory=list, description="Missing-document hints.")
    error: str | None = Field(default=None, description="Failure reason when status is error.")


class MissingDocumentsTool(BaseTool[MissingDocumentsQuery, MissingDocumentsResult]):
    """Read missing-document hints without requesting or uploading documents."""

    def __init__(self, config: MissingDocumentsConfig):
        super().__init__(config)

    def run(self, params: MissingDocumentsQuery) -> MissingDocumentsResult:
        try:
            hints = self.config.hints[: params.limit]
            return MissingDocumentsResult(status="ok" if hints else "not_found", hints=hints)
        except (AttributeError, TypeError) as error:
            return MissingDocumentsResult(status="error", error=type(error).__name__)


class FinancialSummaryConfig(BaseToolConfig):
    """Approved income and expense totals supplied by Auto-invoice."""

    income_minor: int = Field(default=0, description="Approved income in minor units.")
    expense_minor: int = Field(default=0, description="Approved expenses in minor units.")


class FinancialSummaryQuery(BaseIOSchema):
    """Request the approved financial summary."""

    currency: str = Field(default="ILS", min_length=3, max_length=3, description="Summary currency.")


class FinancialSummaryResult(BaseIOSchema):
    """Read-only approved income and expense totals."""

    status: Literal["ok", "error"] = Field(..., description="Typed outcome.")
    income_minor: int = Field(default=0, description="Approved income in minor units.")
    expense_minor: int = Field(default=0, description="Approved expenses in minor units.")
    balance_minor: int = Field(default=0, description="Income minus expenses in minor units.")
    currency: str = Field(default="ILS", description="Summary currency.")
    error: str | None = Field(default=None, description="Failure reason when status is error.")


class FinancialSummaryTool(BaseTool[FinancialSummaryQuery, FinancialSummaryResult]):
    """Read approved income and expense totals without recalculating tax."""

    def __init__(self, config: FinancialSummaryConfig):
        super().__init__(config)

    def run(self, params: FinancialSummaryQuery) -> FinancialSummaryResult:
        try:
            return FinancialSummaryResult(
                status="ok",
                income_minor=self.config.income_minor,
                expense_minor=self.config.expense_minor,
                balance_minor=self.config.income_minor - self.config.expense_minor,
                currency=params.currency,
            )
        except (AttributeError, TypeError) as error:
            return FinancialSummaryResult(status="error", error=type(error).__name__)
