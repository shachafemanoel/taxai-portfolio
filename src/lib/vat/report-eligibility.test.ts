import test from 'node:test';
import assert from 'node:assert/strict';
import { isVatReportEligible } from './report-eligibility';

const cleanInvoice = {
  id: 'inv-clean',
  date: '2026-05-01',
  invoiceNumber: '100',
  aiStatus: 'PROCESSED',
  amount: 100,
  vat: 18,
  totalAmount: 118,
  isDeleted: false,
};

const cleanExpense = {
  id: 'exp-clean',
  date: '2026-05-01',
  aiStatus: 'PROCESSED',
  amount: 100,
  vat: 18,
  totalAmount: 118,
  isDeleted: false,
};

test('VAT eligibility accepts clean invoice and expense records', () => {
  assert.equal(isVatReportEligible(cleanInvoice, { kind: 'invoice' }), true);
  assert.equal(isVatReportEligible(cleanExpense, { kind: 'expense' }), true);
});

test('VAT eligibility rejects unsafe invoice states', () => {
  const cases = [
    { needsReview: true },
    { aiStatus: 'DUPLICATE' },
    { aiStatus: 'REJECTED' },
    { businessRelevance: 'personal' },
    { isDeleted: true },
    { deletedAt: '2026-05-02T00:00:00.000Z' },
    { duplicateWarning: true },
    { validationResult: { status: 'needs_review', issues: [{ code: 'missing_tax_id' }] } },
    { validationResult: { status: 'approved' }, vat: 99 },
    { invoiceNumber: '' },
  ];

  for (const patch of cases) {
    assert.equal(isVatReportEligible({ ...cleanInvoice, ...patch }, { kind: 'invoice' }), false);
  }
});

test('VAT eligibility rejects duplicate warning metadata from scan jobs', () => {
  const scanJob = {
    validationResult: {
      warnings: [{ code: 'near_duplicate', message: 'possible duplicate' }],
    },
  };

  assert.equal(isVatReportEligible(cleanExpense, { kind: 'expense', scanJob }), false);
});
