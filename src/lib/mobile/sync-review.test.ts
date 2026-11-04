import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMobileAiStatus } from './sync';
import type { MobileSyncRecord } from './sync-schemas';

function makeRecord(overrides: Partial<MobileSyncRecord> = {}): MobileSyncRecord {
  return {
    localId: 'local-1',
    kind: 'expense',
    subtotal: 100,
    vatAmount: 18,
    totalAmount: 118,
    currency: 'ILS',
    isDeleted: false,
    invoiceNumber: 'INV-1',
    checksum: 'sha256:1',
    supplierTaxId: '515151515',
    ...overrides,
  };
}

test('mobile sync review calculation preserves explicit needsReview true', () => {
  const result = computeMobileAiStatus(makeRecord({
    needsReview: true,
    reviewReasons: ['uncertain_classification'],
  }));

  assert.equal(result.needsReview, true);
  assert.equal(result.aiStatus, 'NEEDS_REVIEW');
  assert.deepEqual(result.reviewReasons, ['uncertain_classification']);
});

test('mobile sync review calculation flags missing checksum, tax ID, VAT mismatch, and personal records', () => {
  const result = computeMobileAiStatus(makeRecord({
    checksum: null,
    supplierTaxId: null,
    customerTaxId: null,
    vatAmount: 99,
    businessRelevance: 'personal',
  }));

  assert.equal(result.needsReview, true);
  assert.ok(result.reviewReasons.includes('missing_source_file'));
  assert.ok(result.reviewReasons.includes('missing_tax_id'));
  assert.ok(result.reviewReasons.includes('vat_total_mismatch'));
  assert.ok(result.reviewReasons.includes('personal_expense'));
});

test('legacy free-text reasons from older builds canonicalize and dedupe against new codes', () => {
  const result = computeMobileAiStatus(makeRecord({
    checksum: null,
    reviewReasons: ['No file checksum (unverified document)', 'some_unknown_code'],
  }));

  assert.equal(result.needsReview, true);
  // Legacy sentence + freshly-derived code collapse to a single canonical entry.
  assert.equal(result.reviewReasons.filter((r) => r === 'missing_source_file').length, 1);
  assert.ok(!result.reviewReasons.includes('No file checksum (unverified document)'));
  // Unknown codes pass through untouched.
  assert.ok(result.reviewReasons.includes('some_unknown_code'));
});
