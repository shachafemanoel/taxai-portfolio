import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSoftDeletedRecord } from './soft-delete';

test('flags isDeleted === true even without deletedAt', () => {
  assert.equal(isSoftDeletedRecord({ isDeleted: true }), true);
});

test('flags deletedAt even when isDeleted is false or missing', () => {
  assert.equal(isSoftDeletedRecord({ isDeleted: false, deletedAt: '2026-01-01T00:00:00Z' }), true);
  assert.equal(isSoftDeletedRecord({ deletedAt: new Date() }), true);
});

test('live records are not flagged', () => {
  assert.equal(isSoftDeletedRecord({ isDeleted: false, deletedAt: null }), false);
  assert.equal(isSoftDeletedRecord({}), false);
  assert.equal(isSoftDeletedRecord(null), false);
  assert.equal(isSoftDeletedRecord(undefined), false);
});

test('truthy-but-not-true isDeleted values do not count as deleted', () => {
  // Firestore data is untyped; only the canonical boolean true means deleted.
  assert.equal(isSoftDeletedRecord({ isDeleted: 'true' as unknown as boolean }), false);
});
