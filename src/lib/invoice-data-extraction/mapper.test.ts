import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInvoiceDataExtractionRawResult,
  mapInvoiceDataExtractionOutputToDraft,
} from '@/lib/invoice-data-extraction/mapper';

test('maps vendor JSON string amounts into normalized draft fields', () => {
  const output = [{
    'Document Type': 'tax_invoice',
    'Income Or Expense': 'expense',
    'Issuer Name': 'Supplier Ltd',
    'Issuer Tax ID': '512345678',
    'Recipient Name': 'My Business',
    'Recipient Tax ID': '123456789',
    'Invoice Number': 'INV-7',
    'Document Date': '2026-01-02',
    Currency: 'ILS',
    'Subtotal Amount': '1,000.00',
    'VAT Amount': '180.00',
    'Total Amount': '1,180.00',
    'Withholding Tax Amount': '50.00',
    'Line Items': '[{"description":"Service","quantity":"1","unitPrice":"1000.00","amount":"1000.00"}]',
  }];

  const { draft } = mapInvoiceDataExtractionOutputToDraft(output);

  assert.equal(draft.supplierName, 'Supplier Ltd');
  assert.equal(draft.issuerTaxId, '512345678');
  assert.equal(draft.recipientTaxId, '123456789');
  assert.equal(draft.invoiceNumber, 'INV-7');
  assert.equal(draft.subtotal, 1000);
  assert.equal(draft.taxAmount, 180);
  assert.equal(draft.totalAmount, 1180);
  assert.equal(draft.withholdingTax, 50);
  assert.equal(draft.isIncome, false);
  assert.equal(draft.lineItems[0]?.amount, 1000);
});

test('preserves raw vendor JSON and exposes snake_case fields for existing normalization', () => {
  const output = [{ 'Total Amount': '₪1,234.56', 'VAT Amount': '188.32' }];
  const raw = buildInvoiceDataExtractionRawResult({
    output,
    extractionId: 'ext_1',
    uploadSessionId: 'sess_1',
  });

  assert.equal(raw.provider, 'invoice_data_extraction');
  assert.equal(raw.rawJson, output);
  assert.equal(raw.extractionMeta?.extractionId, 'ext_1');
  assert.equal(raw.extractedFields?.total_amount, 1234.56);
  assert.equal(raw.extractedFields?.vat_amount, 188.32);
});

test('line item JSON parsing failures do not crash mapper', () => {
  const { draft } = mapInvoiceDataExtractionOutputToDraft([{ 'Line Items': 'not json' }]);
  assert.deepEqual(draft.lineItems, []);
});

test('huge ID-like total is not accepted without money context', () => {
  const { draft } = mapInvoiceDataExtractionOutputToDraft([{ 'Total Amount': '123456782' }]);
  assert.equal(draft.totalAmount, null);
  assert.ok(draft.issues.some((issue) => issue.includes('identity-like')));
});
