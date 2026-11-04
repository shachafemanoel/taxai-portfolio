import test from 'node:test';
import assert from 'node:assert/strict';
import { extractFromText } from '@/lib/ai/text-parser';

test('marketplace invoice prefers invoice date over generation date', () => {
  const result = extractFromText(`
    חשבונית מס
    מספר: 111999001
    תאריך הפקת החשבונית: 18.05.2026
    תאריך החשבונית: 15.05.2026
    סה"כ לפני מע"מ 100.00
    מע"מ 18% 18.00
    סה"כ 118.00
  `);
  assert.equal(result.documentType, 'tax_invoice');
  assert.equal(result.invoiceNumber, '111999001');
  assert.equal(result.date, '2026-05-15');
});

test('reversed Hebrew invoice layout prefers accounting date and finds document number', () => {
  const result = extractFromText(`
    סמ תינובשח
    2099999 סמ תינובשח
    31/05/2026 : תינובשח ךיראת
    04/06/2026 : הקפה ךיראת
    276.28 : כ"הס
    49.73 : 18.00% מ"עמ
    326.01 : םולשתל כ"הס
  `);
  assert.equal(result.documentType, 'tax_invoice');
  assert.equal(result.invoiceNumber, '2099999');
  assert.equal(result.date, '2026-05-31');
});

test('combined invoice receipt remains one taxable document', () => {
  const result = extractFromText(`
    רוקמ - 55699 :רפסמ הלבק/סמ תינובשח
    25/06/2026 :ךיראת
    1,000.00 :מ"עמ ינפל כ"הס
    180.00 :(18%) מ"עמ
    1,180.00 :םולשתל כ"הס
  `);
  assert.equal(result.documentType, 'tax_invoice_receipt');
  assert.equal(result.invoiceNumber, '55699');
  assert.equal(result.date, '2026-06-25');
});

test('receipt from an explicitly exempt dealer never invents VAT', () => {
  const result = extractFromText(`
    עוסק פטור 000000000
    קבלה מספר 32001
    תאריך: 12/06/2026
    סה"כ 118.00
  `);
  assert.equal(result.documentType, 'receipt');
  assert.equal(result.amount, 118);
  assert.equal(result.vat, 0);
  assert.equal(result.totalAmount, 118);
});

test('thermal receipt supports amount-before-label RTL OCR', () => {
  const result = extractFromText(`
    הלבק/סמ תינובשח
    000309901299999 :רוקמ
    29/06/26 :ךיראת
    58.72 מ"עמ אלל כ"הס
    10.57 18% מ"עמ
    69.29 מ"עמ ללוכ כ"הס
  `);
  assert.equal(result.documentType, 'tax_invoice_receipt');
  assert.equal(result.amount, 58.72);
  assert.equal(result.vat, 10.57);
  assert.equal(result.totalAmount, 69.29);
});
