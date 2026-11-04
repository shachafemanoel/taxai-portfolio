from .schemas import AccountingProposal, CriticResult


def review_proposal(proposal: AccountingProposal) -> CriticResult:
    """Reject proposals that are not evidence-backed or imply autonomous action."""
    reasons: list[str] = []
    if any(not field.evidence_labels for field in proposal.proposed_fields):
        reasons.append("field_without_evidence")
    autonomous_claims = ("אושר אוטומטית", "דווח לרשות", "בוצע ייצוא", "שיניתי את")
    if any(claim in proposal.summary_he for claim in autonomous_claims):
        reasons.append("autonomous_action_claim")
    if proposal.status == "typed_failure" and not proposal.error_code:
        reasons.append("failure_without_code")
    return CriticResult(accepted=not reasons, reasons=reasons)
