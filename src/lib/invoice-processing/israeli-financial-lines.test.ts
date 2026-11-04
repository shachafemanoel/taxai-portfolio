import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyIsraeliFinancialExtraction,
  extractIsraeliFinancialLines,
} from '@/lib/vat/israeli-financial-lines';
import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';

const woltText = `
חשבונית מס
עוסק מורשה: 123456782
מספר: 111000101
תאריך החשבונית: 15.03.2026
דמי משלוח עמלות 1 2,612.83
טיפים עמלות 1 72.03
סה"כ לפני מע"מ 2,684.86
מע״מ 18% 483.28
סה״כ 3,168.14
`;

const dalkanInvoiceText = `
: חשבונית תאריך
28/02/2026
מ"בע פאמפי
2033904
מס חשבונית
כ"סהמחירכמותתשלומים
303.47
5.8352.05095 בנזין רכישות
6.836.831.000(אוניברסלי)חודשי שימוש דמי בגין חיוב
310.30
: כ"סה
366.15
: בסכום
55.85
:
18.00%
מ"מע
366.15
: לתשלום כ"סה
`;

const dalkanReportText = `
מ"בע פאמפי
לרכב רכישות פירוט ח"דו
02/2026
: עיבוד חודש
כ"סהכ"סהרכישה סכוםשמניםרכישותכמותמונהשםתחנה
לתשלוםהנחהברוטושונות /דלקדלקיםמ"קפריטס"מת
54.211.9756.1856.187.88095 בנזיןכןרמה-דלק02/02/2026 19:28
358.0913.03371.12371.1252.050
: לרכב כ"סה
`;

const woltInvoiceAndReceiptCase = `
חשבונית מס
מספר: 111000106
תאריך החשבונית: 22.04.2026
דמי משלוח 544.43
טיפים 8.47
סה״כ לפני מע״מ 552.90
מע״מ 18% 99.53
סה״כ 652.43
`;

const reversedMarketplaceInvoice = `
סמ תינובשח
111999001 :רפסמ
100.00 מ"עמ ינפל כ"הס
18.00 18% מ"עמ
118.00 כ"הס
`;

test('extractIsraeliFinancialLines extracts Wolt final invoice totals', () => {
  const result = extractIsraeliFinancialLines(woltText, { sourceRole: 'primary_invoice' });

  assert.ok(result);
  assert.equal(result.amount, 2684.86);
  assert.equal(result.vat, 483.28);
  assert.equal(result.totalAmount, 3168.14);
  assert.equal(result.vatMatches, true);
  assert.ok(result.confidence >= 0.84);
});

test('extractIsraeliFinancialLines prefers Dalkan invoice final total over supporting report totals', () => {
  const invoice = extractIsraeliFinancialLines(dalkanInvoiceText, {
    fileName: 'DR0000049133_002033904S_202602.pdf',
    sourceRole: 'primary_invoice',
  });
  const report = extractIsraeliFinancialLines(dalkanReportText, {
    fileName: 'DR0000049133_002033904D2_202602.pdf',
    sourceRole: 'supporting_report',
  });

  assert.ok(invoice);
  assert.equal(invoice.amount, 310.3);
  assert.equal(invoice.vat, 55.85);
  assert.equal(invoice.totalAmount, 366.15);
  assert.equal(report, null);
});

test('applyIsraeliFinancialExtraction corrects AI VAT-on-gross mistakes', () => {
  const normalized = normalizeIsraeliVatLine({
    amount: 366.15,
    vat: 65.91,
    totalAmount: 366.15,
    currency: 'ILS',
  });

  assert.equal(normalized.amount, 310.3);
  assert.equal(normalized.vat, 55.85);
  assert.equal(normalized.totalAmount, 366.15);

  const applied = applyIsraeliFinancialExtraction({
    amount: 366.15,
    vat: 65.91,
    totalAmount: 366.15,
    currency: 'ILS',
  }, dalkanInvoiceText, { sourceRole: 'primary_invoice' });

  assert.equal(applied.data.amount, 310.3);
  assert.equal(applied.data.vat, 55.85);
  assert.equal(applied.data.totalAmount, 366.15);
  assert.equal(applied.changed, true);
});

test('extractIsraeliFinancialLines keeps Wolt tax-invoice totals separate from its receipt', () => {
  const result = extractIsraeliFinancialLines(woltInvoiceAndReceiptCase, {
    sourceRole: 'primary_invoice',
  });

  assert.ok(result);
  assert.equal(result.amount, 552.9);
  assert.equal(result.vat, 99.53);
  assert.equal(result.totalAmount, 652.43);
});

test('extractIsraeliFinancialLines reads reversed Hebrew PDF labels', () => {
  const result = extractIsraeliFinancialLines(reversedMarketplaceInvoice, { sourceRole: 'primary_invoice' });
  assert.ok(result);
  assert.equal(result.amount, 100);
  assert.equal(result.vat, 18);
  assert.equal(result.totalAmount, 118);
});

test('extractIsraeliFinancialLines derives reversed invoice net from printed VAT and total', () => {
  const result = extractIsraeliFinancialLines(`
    276.28 : כ"הס
    326.01 : םוכסב
    49.73 : 18.00% מ"עמ
    326.01 : םולשתל כ"הס
  `, { sourceRole: 'primary_invoice' });
  assert.ok(result);
  assert.equal(result.amount, 276.28);
  assert.equal(result.vat, 49.73);
  assert.equal(result.totalAmount, 326.01);
});
