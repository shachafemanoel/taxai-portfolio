import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAutoApplyReviewValidation,
  validateReviewRecord,
} from '@/lib/review-queue/validation';

test('validateReviewRecord catches totals mismatch, invalid VAT, future date, and invalid tax id', () => {
  const report = validateReviewRecord({
    kind: 'expense',
    counterpartyName: 'Acme Ltd',
    invoiceNumber: 'INV-22',
    amount: 100,
    vat: 40,
    totalAmount: 118,
    date: '2030-01-01',
    taxId: '1234',
    currency: 'ILS',
    documentType: 'invoice',
    category: 'office',
    branch: null,
    address: null,
    paymentMethod: null,
    cardLastFour: null,
    installments: null,
  });

  assert.equal(report.verdict, 'needs_review');
  assert.ok(report.findings.some((finding) => finding.code === 'totals_mismatch'));
  assert.ok(report.findings.some((finding) => finding.code === 'invalid_vat_rate'));
  assert.ok(report.findings.some((finding) => finding.code === 'date_in_future'));
  assert.ok(report.findings.some((finding) => finding.code === 'invalid_tax_id'));
  assert.equal(canAutoApplyReviewValidation(report), false);
});

test('validateReviewRecord allows warning-free approved documents to auto apply', () => {
  const report = validateReviewRecord({
    kind: 'invoice',
    counterpartyName: 'Acme Ltd',
    invoiceNumber: 'INV-99',
    amount: 100,
    vat: 18,
    totalAmount: 118,
    date: '2026-03-01',
    taxId: '512345678',
    currency: 'ILS',
    documentType: 'invoice',
    category: 'services',
    branch: null,
    address: null,
    paymentMethod: null,
    cardLastFour: null,
    installments: null,
  });

  assert.equal(report.verdict, 'approved');
  assert.equal(report.findings.length, 0);
  assert.equal(canAutoApplyReviewValidation(report), true);
});
