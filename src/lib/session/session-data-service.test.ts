import test from 'node:test';
import assert from 'node:assert/strict';
import { isActiveSessionScanJob, isActiveAccountingRecord } from './session-document-visibility';

test('session workspace excludes deleted and user-rejected scan jobs', () => {
  assert.equal(isActiveSessionScanJob({ status: 'needs_review' }), true);
  assert.equal(isActiveSessionScanJob({ status: 'ready_for_user_approval' }), true);

  assert.equal(isActiveSessionScanJob({ status: 'rejected' }), false);
  assert.equal(isActiveSessionScanJob({ isDeleted: true, status: 'needs_review' }), false);
  assert.equal(isActiveSessionScanJob({ deletedAt: '2026-06-14T10:00:00.000Z', status: 'needs_review' }), false);
  assert.equal(isActiveSessionScanJob({ notTaxRelevant: true, status: 'needs_review' }), false);
  assert.equal(isActiveSessionScanJob({ status: 'NOT_TAX_RELEVANT' }), false);
});

test('isActiveAccountingRecord filters invoice/expense workspace records', () => {
  // Active records are visible
  assert.equal(isActiveAccountingRecord({ aiStatus: 'PROCESSED' }), true);
  assert.equal(isActiveAccountingRecord({ aiStatus: 'NEEDS_REVIEW', needsReview: true }), true);

  // Soft-deleted records (delete / reject / soft_delete actions)
  assert.equal(isActiveAccountingRecord({ isDeleted: true }), false);
  assert.equal(isActiveAccountingRecord({ deletedAt: '2026-06-14T10:00:00.000Z' }), false);

  // mark_not_tax_relevant result
  assert.equal(isActiveAccountingRecord({ notTaxRelevant: true }), false);
  assert.equal(isActiveAccountingRecord({ status: 'NOT_TAX_RELEVANT' }), false);

  // mark_duplicate result — must now be excluded (isDeleted + deletedAt set by server)
  assert.equal(isActiveAccountingRecord({ aiStatus: 'REJECTED', isDeleted: true, deletedAt: '2026-06-14T10:00:00.000Z' }), false);

  // mark_duplicate WITHOUT soft-delete flags — would incorrectly remain visible (legacy gap)
  assert.equal(isActiveAccountingRecord({ aiStatus: 'REJECTED' }), true, 'legacy gap: REJECTED alone is not enough to hide record');
});
