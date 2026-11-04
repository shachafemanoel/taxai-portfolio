/**
 * Tests for canonical document status normalization.
 * Run with: npx tsx --test src/lib/documents/document-status.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toCanonicalScanJobStatus,
  toMobileDocumentStatus,
  isValidStatusTransition,
  type CanonicalScanJobStatus,
} from './document-status.js';

// ---------------------------------------------------------------------------
// toCanonicalScanJobStatus — legacy mapping
// ---------------------------------------------------------------------------

test('toCanonicalScanJobStatus: pending → queued', () => {
  assert.equal(toCanonicalScanJobStatus('pending'), 'queued');
});

test('toCanonicalScanJobStatus: processed → ready_for_user_approval', () => {
  assert.equal(toCanonicalScanJobStatus('processed'), 'ready_for_user_approval');
});

test('toCanonicalScanJobStatus: review → ready_for_user_approval', () => {
  assert.equal(toCanonicalScanJobStatus('review'), 'ready_for_user_approval');
});

test('toCanonicalScanJobStatus: completed → persisted', () => {
  assert.equal(toCanonicalScanJobStatus('completed'), 'persisted');
});

test('toCanonicalScanJobStatus: transient_failure → needs_review', () => {
  assert.equal(toCanonicalScanJobStatus('transient_failure'), 'needs_review');
});

test('toCanonicalScanJobStatus: canonical statuses pass through unchanged', () => {
  const canonicals: CanonicalScanJobStatus[] = [
    'uploaded', 'queued', 'processing', 'needs_review',
    'ready_for_user_approval', 'approved', 'persisted', 'rejected', 'failed', 'duplicate',
  ];
  for (const s of canonicals) {
    assert.equal(toCanonicalScanJobStatus(s), s, `Expected ${s} to be a no-op`);
  }
});

test('toCanonicalScanJobStatus: null/undefined → needs_review', () => {
  assert.equal(toCanonicalScanJobStatus(null), 'needs_review');
  assert.equal(toCanonicalScanJobStatus(undefined), 'needs_review');
  assert.equal(toCanonicalScanJobStatus(''), 'needs_review');
});

test('toCanonicalScanJobStatus: unknown → needs_review', () => {
  assert.equal(toCanonicalScanJobStatus('some_unknown_status_XYZ'), 'needs_review');
});

test('toCanonicalScanJobStatus: case-insensitive', () => {
  assert.equal(toCanonicalScanJobStatus('PENDING'), 'queued');
  assert.equal(toCanonicalScanJobStatus('Processed'), 'ready_for_user_approval');
});

// ---------------------------------------------------------------------------
// toMobileDocumentStatus — ScanJob → mobile API status
// ---------------------------------------------------------------------------

test('toMobileDocumentStatus: draft states', () => {
  for (const s of ['uploaded', 'queued', 'processing'] as CanonicalScanJobStatus[]) {
    assert.equal(toMobileDocumentStatus(s), 'draft', `${s} should be draft`);
  }
});

test('toMobileDocumentStatus: ready_for_user_approval → readyForUserApproval', () => {
  assert.equal(toMobileDocumentStatus('ready_for_user_approval'), 'readyForUserApproval');
});

test('toMobileDocumentStatus: needs_review with valid validation → readyForUserApproval', () => {
  assert.equal(
    toMobileDocumentStatus('needs_review', { validationApproved: true }),
    'readyForUserApproval',
  );
});

test('toMobileDocumentStatus: needs_review without validation → needsReview', () => {
  assert.equal(toMobileDocumentStatus('needs_review'), 'needsReview');
});

test('toMobileDocumentStatus: duplicate flag overrides status', () => {
  assert.equal(
    toMobileDocumentStatus('ready_for_user_approval', { hasDuplicates: true }),
    'duplicate',
  );
});

test('toMobileDocumentStatus: approved → readyForUserApproval (linked record)', () => {
  assert.equal(toMobileDocumentStatus('approved'), 'readyForUserApproval');
});

test('toMobileDocumentStatus: persisted → persisted', () => {
  assert.equal(toMobileDocumentStatus('persisted'), 'persisted');
});

test('toMobileDocumentStatus: failed → failed', () => {
  assert.equal(toMobileDocumentStatus('failed'), 'failed');
  assert.equal(toMobileDocumentStatus('duplicate'), 'duplicate');
});

// ---------------------------------------------------------------------------
// Critical regression: processed was wrongly mapped to 'draft'
// ---------------------------------------------------------------------------

test('REGRESSION: processed ScanJob must NOT produce draft mobile status', () => {
  const canonical = toCanonicalScanJobStatus('processed');
  const mobile = toMobileDocumentStatus(canonical);
  assert.notEqual(mobile, 'draft', 'processed documents must never show as draft');
  assert.equal(mobile, 'readyForUserApproval');
});

test('REGRESSION: pending ScanJob produces draft mobile status (still processing)', () => {
  const canonical = toCanonicalScanJobStatus('pending');
  const mobile = toMobileDocumentStatus(canonical);
  assert.equal(mobile, 'draft');
});

// ---------------------------------------------------------------------------
// isValidStatusTransition
// ---------------------------------------------------------------------------

test('isValidStatusTransition: valid transitions', () => {
  assert.ok(isValidStatusTransition('uploaded', 'queued'));
  assert.ok(isValidStatusTransition('queued', 'processing'));
  assert.ok(isValidStatusTransition('processing', 'ready_for_user_approval'));
  assert.ok(isValidStatusTransition('processing', 'needs_review'));
  assert.ok(isValidStatusTransition('processing', 'failed'));
  assert.ok(isValidStatusTransition('ready_for_user_approval', 'approved'));
  assert.ok(isValidStatusTransition('approved', 'persisted'));
  assert.ok(isValidStatusTransition('needs_review', 'persisted'));
  assert.ok(isValidStatusTransition('ready_for_user_approval', 'rejected'));
  assert.ok(isValidStatusTransition('needs_review', 'ready_for_user_approval'));
  assert.ok(isValidStatusTransition('failed', 'queued'));  // retry
});

test('isValidStatusTransition: invalid transitions', () => {
  assert.ok(!isValidStatusTransition('persisted', 'needs_review')); // terminal → backward
  assert.ok(!isValidStatusTransition('rejected', 'approved'));      // terminal → forward
  assert.ok(!isValidStatusTransition('uploaded', 'approved'));      // skip stages
  assert.ok(!isValidStatusTransition('processing', 'uploaded'));    // backward
});
