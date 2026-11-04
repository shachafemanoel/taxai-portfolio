/**
 * Canonical document processing status model.
 *
 * Single source of truth for status strings shared between:
 *   - ScanJob Firestore records (status field)
 *   - Mobile API preview responses (MobileDocumentPreview.status)
 *   - Workspace document stage (WorkspaceDocumentStage)
 *   - Firebase invoice/expense records (aiStatus field)
 *   - iOS Swift client (DocumentProcessingStatus enum, snake_case raw values)
 *
 * DO NOT add new status strings without updating all four layers above.
 */

// ---------------------------------------------------------------------------
// Canonical types
// ---------------------------------------------------------------------------

/**
 * The lifecycle a ScanJob record passes through.
 * These values are persisted in Firestore — never rename without a migration.
 */
export type CanonicalScanJobStatus =
  | 'uploaded'          // file received, not yet in queue
  | 'queued'            // waiting for AI processing
  | 'processing'        // AI extraction actively running
  | 'needs_review'      // AI finished but document has validation issues
  | 'ready_for_user_approval'  // AI finished and document looks good, awaiting user confirm
  | 'approved'          // user approved; linked invoice/expense record created
  | 'persisted'         // invoice/expense record exists and scan job is terminal
  | 'rejected'          // user rejected (duplicate, personal, etc.)
  | 'failed'            // unrecoverable processing error
  | 'duplicate';        // exact duplicate of an already-approved document

/**
 * Status values returned to the iOS mobile client in MobileDocumentPreview.
 * These are camelCase because the schema was designed that way — keep stable.
 */
export type MobileDocumentStatus =
  | 'draft'                  // still being processed by AI
  | 'needsReview'            // AI done, document has issues needing user attention
  | 'readyForUserApproval'   // AI done, document is clean — show Approve/Reject CTA
  | 'persisted'              // linked invoice/expense exists — no approval CTA
  | 'duplicate'              // detected as exact or near-duplicate
  | 'failed';                // unrecoverable error

/**
 * Status shown in the workspace UI layer.
 * Matches WorkspaceDocumentStage in document-workspace-service.ts.
 */
export type WorkspaceStage =
  | 'processing'
  | 'needs_review'
  | 'ready_to_approve'
  | 'approved'
  | 'failed'
  | 'duplicate';

// ---------------------------------------------------------------------------
// Legacy → Canonical mapping
// ---------------------------------------------------------------------------

const LEGACY_TO_CANONICAL: Record<string, CanonicalScanJobStatus> = {
  // Old status names
  pending:   'queued',
  processed: 'ready_for_user_approval',
  review:    'ready_for_user_approval',
  completed: 'persisted',
  // Already canonical — included for completeness
  uploaded:   'uploaded',
  queued:     'queued',
  processing: 'processing',
  needs_review: 'needs_review',
  ready_for_user_approval: 'ready_for_user_approval',
  approved: 'approved',
  persisted: 'persisted',
  rejected: 'rejected',
  failed:   'failed',
  duplicate: 'duplicate',
  // Fallback for error states
  transient_failure: 'needs_review',
};

/**
 * Converts any raw status string (including legacy values) to the canonical
 * ScanJobStatus. Unknown values become 'needs_review' so they surface for
 * user inspection rather than silently failing.
 */
export function toCanonicalScanJobStatus(raw: string | null | undefined): CanonicalScanJobStatus {
  if (!raw) return 'needs_review';
  const normalized = raw.toLowerCase().trim();
  const mapped = LEGACY_TO_CANONICAL[normalized];
  if (mapped) return mapped;
  console.warn(`[document-status] Unknown status '${raw}' — defaulting to needs_review`);
  return 'needs_review';
}

// ---------------------------------------------------------------------------
// ScanJob status → Mobile API status
// ---------------------------------------------------------------------------

/**
 * Maps a canonical ScanJob status to the status string returned in the
 * MobileDocumentPreview API response.
 *
 * Call this (not statusForJob()) whenever building a mobile preview.
 * The `hasDuplicates` flag is used to short-circuit to 'duplicate' before
 * checking the canonical status.
 */
export function toMobileDocumentStatus(
  status: CanonicalScanJobStatus,
  opts?: { hasDuplicates?: boolean; validationApproved?: boolean },
): MobileDocumentStatus {
  const { hasDuplicates = false, validationApproved = false } = opts ?? {};

  if (hasDuplicates) return 'duplicate';

  switch (status) {
    case 'uploaded':
    case 'queued':
    case 'processing':
      return 'draft';

    case 'ready_for_user_approval':
      return 'readyForUserApproval';

    case 'needs_review':
      return validationApproved ? 'readyForUserApproval' : 'needsReview';

    case 'approved':
      // Legacy approved scan jobs may still be waiting for the client to fetch
      // the linked record. Keep them actionable for backward compatibility.
      return 'readyForUserApproval';

    case 'persisted':
      return 'persisted';

    case 'rejected':
      return 'needsReview';

    case 'failed':
    case 'duplicate':
      return status;
  }
}

// ---------------------------------------------------------------------------
// Firebase aiStatus → Workspace stage
// ---------------------------------------------------------------------------

/**
 * Maps a Firebase invoice/expense aiStatus field to the workspace stage.
 * Firebase uses SCREAMING_SNAKE_CASE convention for historical reasons.
 */
export function aiStatusToWorkspaceStage(aiStatus: string | null | undefined): WorkspaceStage {
  const s = String(aiStatus ?? '').toUpperCase();
  switch (s) {
    case 'PROCESSED':
      return 'approved';
    case 'NEEDS_REVIEW':
    case 'NEEDS_MANUAL_REVIEW':
      return 'needs_review';
    case 'REJECTED':
    case 'DUPLICATE':
    case 'FLAGGED':
      return 'failed';
    default:
      return 'needs_review';
  }
}

// ---------------------------------------------------------------------------
// Valid state-transition guard
// ---------------------------------------------------------------------------

const ALLOWED_TRANSITIONS: Record<CanonicalScanJobStatus, ReadonlySet<CanonicalScanJobStatus>> = {
  uploaded:               new Set(['queued', 'processing', 'failed']),
  queued:                 new Set(['processing', 'failed']),
  processing:             new Set(['ready_for_user_approval', 'needs_review', 'failed', 'duplicate']),
  ready_for_user_approval: new Set(['approved', 'rejected', 'duplicate', 'needs_review']),
  needs_review:           new Set(['ready_for_user_approval', 'approved', 'persisted', 'rejected', 'failed']),
  approved:               new Set(['persisted']),
  persisted:              new Set([]),   // terminal — linked accounting row exists
  rejected:               new Set([]),   // terminal
  failed:                 new Set(['queued']),  // allow retry by re-queuing
  duplicate:              new Set(['needs_review']),  // allow override
};

/**
 * Returns true if the transition from `from` → `to` is valid.
 * Server code should log a warning (not throw) when this returns false,
 * to avoid disrupting existing records that may be in unexpected states.
 */
export function isValidStatusTransition(
  from: CanonicalScanJobStatus,
  to: CanonicalScanJobStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from]?.has(to) ?? false;
}
