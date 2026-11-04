import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReportCsv,
  calculateSessionTotals,
  isDocumentIncluded,
  type FinancialDocument,
} from '@/lib/services/reporting-calculations';

function makeDoc(overrides: Partial<FinancialDocument>): FinancialDocument {
  return {
    id: overrides.id || crypto.randomUUID(),
    kind: overrides.kind || 'expense',
    amount: overrides.amount ?? 100,
    vat: overrides.vat ?? 17,
    totalAmount: overrides.totalAmount ?? 117,
    createdAt: overrides.createdAt ?? new Date('2026-04-21T10:00:00.000Z'),
    date: overrides.date ?? new Date('2026-04-21T10:00:00.000Z'),
    aiStatus: overrides.aiStatus ?? 'PROCESSED',
    currency: overrides.currency ?? 'ILS',
    taxSessionId: overrides.taxSessionId ?? 'ts_1',
    invoiceNumber: overrides.invoiceNumber ?? 'INV-1',
    deletedAt: overrides.deletedAt ?? null,
    isDeleted: overrides.isDeleted ?? false,
    needsReview: overrides.needsReview ?? false,
    businessRelevance: overrides.businessRelevance ?? null,
    validationResult: overrides.validationResult ?? undefined,
    scanStatus: overrides.scanStatus ?? 'approved',
    duplicateWarning: overrides.duplicateWarning ?? false,
  };
}

test('report totals include only valid documents', () => {
  const docs: FinancialDocument[] = [
    makeDoc({ kind: 'invoice', totalAmount: 1170, vat: 170 }),
    makeDoc({ kind: 'expense', totalAmount: 585, vat: 85 }),
    makeDoc({ kind: 'invoice', aiStatus: 'MANUAL_REVIEW', totalAmount: 999 }),
  ];

  const totals = calculateSessionTotals(docs);
  assert.equal(totals.income, 1170);
  assert.equal(totals.expenses, 585);
  assert.equal(totals.estimatedVatOut, 170);
  assert.equal(totals.estimatedVatIn, 85);
  assert.equal(totals.estimatedBalance, 85);
  assert.equal(totals.documentCount, 2);
});

test('duplicates are excluded from totals', () => {
  const duplicateDoc = makeDoc({ duplicateWarning: true, totalAmount: 999, vat: 145 });
  assert.equal(isDocumentIncluded(duplicateDoc), false);
});

test('personal, deleted, review, and rejected documents are excluded from totals', () => {
  const docs: FinancialDocument[] = [
    makeDoc({ kind: 'invoice', id: 'clean', totalAmount: 118, vat: 18 }),
    makeDoc({ kind: 'invoice', id: 'review', needsReview: true, totalAmount: 999, vat: 180 }),
    makeDoc({ kind: 'invoice', id: 'personal', businessRelevance: 'personal', totalAmount: 999, vat: 180 }),
    makeDoc({ kind: 'invoice', id: 'deleted', isDeleted: true, totalAmount: 999, vat: 180 }),
    makeDoc({ kind: 'invoice', id: 'rejected', aiStatus: 'REJECTED', totalAmount: 999, vat: 180 }),
  ];

  const totals = calculateSessionTotals(docs);
  assert.equal(totals.income, 118);
  assert.equal(totals.estimatedVatOut, 18);
  assert.equal(totals.documentCount, 1);
});

test('rejected and failed scans are excluded', () => {
  assert.equal(isDocumentIncluded(makeDoc({ scanStatus: 'rejected' })), false);
  assert.equal(isDocumentIncluded(makeDoc({ scanStatus: 'failed' })), false);
});

test('csv export has stable shape', () => {
  const csv = buildReportCsv({
    periodStart: '2026-04-01T00:00:00.000Z',
    periodEnd: '2026-05-01T00:00:00.000Z',
    currency: 'ILS',
    totals: {
      income: 100,
      expenses: 40,
      deductibleExpenses: 40,
      estimatedVatIn: 6,
      estimatedVatOut: 17,
      estimatedBalance: 11,
    },
  });

  const lines = csv.split('\n');
  assert.equal(lines[0], 'metric,value,currency');
  assert.match(lines.join('\n'), /estimatedBalance,11.00,ILS/);
});

test('dashboard summary logic can be derived from totals result', () => {
  const docs = [
    makeDoc({ kind: 'invoice', totalAmount: 200, vat: 34 }),
    makeDoc({ kind: 'expense', totalAmount: 50, vat: 8.5 }),
  ];
  const totals = calculateSessionTotals(docs);
  assert.equal(totals.documentCount, 2);
  assert.equal(totals.estimatedBalance, 25.5);
});
