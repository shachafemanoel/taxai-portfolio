import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureOnePrimary,
  makeRelatedFile,
  reconcileFieldEvidence,
  relatedFilesFromRecord,
} from './related-files';

function file(name: string, role: Parameters<typeof makeRelatedFile>[0]['role'], isPrimary = false) {
  return makeRelatedFile({
    buffer: Buffer.from(name),
    fileName: name,
    mimeType: 'application/pdf',
    role,
    source: 'gmail',
    storagePath: `users/u/gmail/${name}`,
    storageUrl: null,
    isPrimary,
  });
}

test('invoice plus receipt keeps one set of accounting totals', () => {
  const invoice = file('stripe-invoice.pdf', 'tax_document', true);
  const receipt = file('stripe-receipt.pdf', 'payment_receipt');
  const reconciled = reconcileFieldEvidence([invoice, receipt], [
    { field: 'subtotal_amount', value: '100', confidence: .99, fileId: invoice.id, page: 1, snippet: null },
    { field: 'vat_amount', value: '18', confidence: .99, fileId: invoice.id, page: 1, snippet: null },
    { field: 'total_amount', value: '118', confidence: .99, fileId: invoice.id, page: 1, snippet: null },
    { field: 'total_amount', value: '118', confidence: .98, fileId: receipt.id, page: 1, snippet: null },
  ]);
  assert.equal(reconciled.values.get('total_amount'), '118');
  assert.deepEqual(reconciled.conflicts, []);
});

test('Wolt payment report corroborates totals while withholding certificate supplies withholding only', () => {
  const invoice = file('wolt-invoice.pdf', 'tax_document', true);
  const report = file('wolt-payment-report.pdf', 'payment_receipt');
  const withholding = file('wolt-withholding.pdf', 'withholding_certificate');
  const reconciled = reconcileFieldEvidence([invoice, report, withholding], [
    { field: 'subtotal_amount', value: '93.37', confidence: .99, fileId: invoice.id, page: 1, snippet: null },
    { field: 'vat_amount', value: '16.81', confidence: .99, fileId: invoice.id, page: 1, snippet: null },
    { field: 'total_amount', value: '110.18', confidence: .99, fileId: invoice.id, page: 1, snippet: null },
    { field: 'total_amount', value: '110.18', confidence: .95, fileId: report.id, page: 1, snippet: null },
    { field: 'withholding_tax', value: '5.51', confidence: .95, fileId: withholding.id, page: 1, snippet: null },
  ]);
  assert.deepEqual(Object.fromEntries(reconciled.values), {
    subtotal_amount: '93.37', vat_amount: '16.81', total_amount: '110.18', withholding_tax: '5.51',
  });
});

test('legacy singular storage becomes a stable synthetic primary file', () => {
  const rows = relatedFilesFromRecord({ id: 'expense-1', storagePath: 'users/u/x.pdf', invoiceNumber: '111' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'legacy-expense-1');
  assert.equal(rows[0].isPrimary, true);
});

test('primary selection remains singular', () => {
  const first = file('a.pdf', 'tax_document', true);
  const second = file('b.pdf', 'tax_document');
  const rows = ensureOnePrimary([first, second], second.id);
  assert.deepEqual(rows.filter((item) => item.isPrimary).map((item) => item.id), [second.id]);
});
