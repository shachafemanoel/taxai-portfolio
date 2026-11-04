/**
 * Deterministic document capability resolver.
 *
 * isReadyForApproval / getDocumentCapabilities — used in the workspace UI layer.
 * canApproveRawRecord — used in server-side API handlers to guard approval routes.
 *
 *
 * Single source of truth for what actions are permitted on a workspace document.
 * Use getDocumentCapabilities() everywhere instead of checking stage/status inline.
 */

import type { WorkspaceDocumentStage } from '@/lib/session/document-workspace-service';
import { isSoftDeletedRecord } from '@/lib/records/soft-delete';
import { isVatTripleConsistent } from '@/lib/vat/vat-math';

export interface CapabilityInput {
  kind: 'invoice' | 'expense' | 'scanJob';
  stage: WorkspaceDocumentStage;
  status: string | null;
  totalAmount: number | null;
  documentDate: string | null;
  title: string;
  amount: number | null;
  vat: number | null;
  isDeleted?: boolean;
  reviewIssues?: string[];
  linkedScanJobId?: string | null;
}

export interface DocumentCapabilities {
  canView: boolean;
  canEdit: boolean;
  canRetry: boolean;
  canManuallyComplete: boolean;
  canApprove: boolean;
  canDelete: boolean;
  blockingReasons: string[];
  recoveryActions: string[];
}

export interface ApprovalReadiness {
  ready: boolean;
  reasons: string[];
}

const PROCESSING_STATUSES = new Set(['pending', 'queued', 'uploaded', 'processing']);
const FAILED_STATUSES = new Set(['failed', 'transient_failure']);

// Review reason codes that are informational only (do not block approval)
const INFORMATIONAL_REVIEW_CODES = new Set([
  'near_duplicate',
  'vendor_needs_review',
  'low_confidence',
]);

function normalizeStatus(status: string | null | undefined): string {
  return String(status ?? '').toLowerCase().trim();
}

function vatMathIsValid(amount: number | null, vat: number | null, totalAmount: number | null): boolean {
  if (amount == null || vat == null || totalAmount == null) return true;
  if (totalAmount <= 0) return false;
  return isVatTripleConsistent(amount, vat, totalAmount);
}

/**
 * Deterministic approval readiness check.
 * Returns reasons array — empty means ready for approval.
 */
export function isReadyForApproval(input: CapabilityInput): ApprovalReadiness {
  const reasons: string[] = [];
  const status = normalizeStatus(input.status);

  if (input.isDeleted) reasons.push('מסמך נמחק');
  if (PROCESSING_STATUSES.has(status)) reasons.push('מסמך בעיבוד');
  if (FAILED_STATUSES.has(status)) reasons.push('סריקה נכשלה — השלם ידנית לפני אישור');
  if (input.stage === 'failed') reasons.push('סריקה נכשלה — השלם ידנית לפני אישור');
  if (input.stage === 'duplicate') reasons.push('מסמך כפול — לא ניתן לאשר');
  if (input.stage === 'processing') reasons.push('מסמך בעיבוד');
  if (input.kind === 'scanJob') reasons.push('מסמך לא עובד לרשומה חשבונאית — המתן לסיום עיבוד');

  if (!input.totalAmount || input.totalAmount <= 0) reasons.push('חסר סכום כולל תקין (> 0)');
  if (!input.documentDate) reasons.push('חסר תאריך מסמך');
  if (!input.title?.trim()) reasons.push('חסר שם צד נגדי');

  if (!vatMathIsValid(input.amount, input.vat, input.totalAmount)) {
    reasons.push('אי-התאמה בחישוב מע״מ (amount + vat ≠ total)');
  }

  const blockingIssues = (input.reviewIssues ?? []).filter(
    (issue) => !INFORMATIONAL_REVIEW_CODES.has(issue),
  );
  if (blockingIssues.length > 0) {
    reasons.push(`בעיות תיקוף פתוחות: ${blockingIssues.slice(0, 3).join(', ')}`);
  }

  return { ready: reasons.length === 0, reasons };
}

/**
 * Server-side approval gate for raw Firestore document data.
 *
 * Use in API handlers before setting aiStatus='PROCESSED'.
 * Works without computing workspace stage — reads fields directly from Firestore.
 *
 * Hard-blocked statuses (REJECTED, DUPLICATE) can never be approved via this path;
 * use the reclassify action instead.
 */
export function canApproveRawRecord(
  data: Record<string, unknown>,
  kind: 'invoice' | 'expense' | 'scanJob',
): ApprovalReadiness {
  if (kind === 'scanJob') {
    return { ready: false, reasons: ['scanJobs cannot be approved directly via this path'] };
  }

  const aiStatus = String(data.aiStatus ?? '').toUpperCase();
  if (aiStatus === 'REJECTED' || aiStatus === 'DUPLICATE') {
    return { ready: false, reasons: [`מסמך ${aiStatus === 'REJECTED' ? 'דחוי' : 'כפול'} — השתמש ב-reclassify`] };
  }

  const isDeleted = isSoftDeletedRecord(data);
  if (isDeleted) return { ready: false, reasons: ['מסמך נמחק'] };

  const reviewReasons = Array.isArray(data.reviewReasons) ? (data.reviewReasons as unknown[]).map(String) : [];
  const isDuplicate = reviewReasons.some((r) =>
    ['duplicate_invoice_number', 'near_duplicate', 'pre_persist_duplicate', 'marked_duplicate'].includes(r),
  );

  const totalAmount = data.totalAmount != null ? Number(data.totalAmount) : null;
  const amount = data.amount != null ? Number(data.amount) : null;
  const vat = data.vat != null ? Number(data.vat) : null;
  const documentDate = (data.date as string | null) ?? (data.documentDate as string | null) ?? null;
  const title = String(data.senderName ?? data.description ?? data.supplierName ?? '').trim();

  // Derive a minimal stage from aiStatus for reuse in isReadyForApproval
  let stage: WorkspaceDocumentStage;
  const normalizedAiStatus = aiStatus.toLowerCase();
  if (['failed', 'rejected'].includes(normalizedAiStatus)) {
    stage = 'failed';
  } else if (['processed'].includes(normalizedAiStatus)) {
    stage = 'approved';
  } else {
    stage = 'needs_review';
  }

  return isReadyForApproval({
    kind,
    stage,
    status: data.aiStatus as string | null,
    totalAmount,
    documentDate,
    title,
    amount,
    vat,
    isDeleted,
    reviewIssues: isDuplicate ? ['duplicate_invoice_number', ...reviewReasons] : reviewReasons,
    linkedScanJobId: null,
  });
}

/**
 * Returns the full capability set for a document in the workspace.
 */
export function getDocumentCapabilities(input: CapabilityInput): DocumentCapabilities {
  const status = normalizeStatus(input.status);
  const isDeleted = Boolean(input.isDeleted);
  const isProcessing = PROCESSING_STATUSES.has(status) || input.stage === 'processing';
  const isFailed = FAILED_STATUSES.has(status) || input.stage === 'failed';
  const isDuplicate = input.stage === 'duplicate';
  const isApproved = input.stage === 'approved';

  const canView = !isDeleted;
  const canEdit = !isDeleted && !isProcessing && input.kind !== 'scanJob';

  // Retry requires a linked scan job (the underlying file) to re-process
  const hasLinkedScanJob = input.kind === 'scanJob' || Boolean(input.linkedScanJobId);
  const canRetry = !isDeleted && (isFailed || status === 'transient_failure') && hasLinkedScanJob;

  const canManuallyComplete = !isDeleted && !isProcessing && !isApproved && input.kind !== 'scanJob';

  let blockingReasons: string[] = [];
  let canApprove = false;

  if (isDeleted || isProcessing || isFailed || isDuplicate) {
    if (isDeleted) blockingReasons.push('מסמך נמחק');
    if (isProcessing) blockingReasons.push('מסמך בעיבוד');
    if (isFailed) blockingReasons.push('סריקה נכשלה — השלם ידנית לפני אישור');
    if (isDuplicate) blockingReasons.push('מסמך כפול — לא ניתן לאשר');
  } else {
    const { ready, reasons } = isReadyForApproval(input);
    canApprove = ready;
    blockingReasons = reasons;
  }

  const recoveryActions: string[] = [];
  if (canRetry) {
    recoveryActions.push('retry_scan');
    recoveryActions.push('retry_ai_agent');
  }
  if (canManuallyComplete && (isFailed || input.stage === 'needs_review')) {
    recoveryActions.push('manual_complete');
  }
  if (!canApprove && canEdit && !isFailed && !isProcessing) {
    recoveryActions.push('edit_fields');
  }

  return {
    canView,
    canEdit,
    canRetry,
    canManuallyComplete,
    canApprove,
    canDelete: !isDeleted,
    blockingReasons,
    recoveryActions,
  };
}
