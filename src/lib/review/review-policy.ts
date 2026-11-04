export type ReviewSeverity = 'low' | 'medium' | 'high';

export interface ReviewPolicyInput {
  taxSessionId: string;
  entityType?: 'invoice' | 'expense' | 'scanJob';
  entityId?: string;
  entity?: Record<string, unknown> | null;
}

export interface ReviewPolicyResult {
  reviewRequired: boolean;
  reasons: string[];
  severity: ReviewSeverity;
}

function getSeverity(reasons: string[]): ReviewSeverity {
  if (reasons.some((reason) => reason.startsWith('missing_') || reason === 'flagged_status')) {
    return 'high';
  }

  if (reasons.length > 1) {
    return 'medium';
  }

  return 'low';
}

export function evaluateReviewPolicy(input: ReviewPolicyInput): ReviewPolicyResult {
  const reasons: string[] = [];
  const entity = input.entity ?? null;

  if (!entity) {
    reasons.push('missing_entity_context');
  }

  const aiStatus = entity?.aiStatus;
  const invoiceNumber = entity?.invoiceNumber;
  const totalAmount = entity?.totalAmount;
  const issueDate = entity?.date ?? entity?.issueDate;
  const scanStatus = entity?.status;

  if (aiStatus === 'FLAGGED' || aiStatus === 'MANUAL_REVIEW') {
    reasons.push('flagged_status');
  }

  if ((input.entityType === 'invoice' || input.entityType === 'expense') && !invoiceNumber) {
    reasons.push('missing_invoice_number');
  }

  if ((input.entityType === 'invoice' || input.entityType === 'expense') && Number(totalAmount || 0) <= 0) {
    reasons.push('invalid_total_amount');
  }

  if ((input.entityType === 'invoice' || input.entityType === 'expense') && !issueDate) {
    reasons.push('missing_issue_date');
  }

  if (input.entityType === 'scanJob' && scanStatus === 'needs_review') {
    reasons.push('scanjob_marked_needs_review');
  }

  return {
    reviewRequired: reasons.length > 0,
    reasons,
    severity: reasons.length > 0 ? getSeverity(reasons) : 'low',
  };
}
