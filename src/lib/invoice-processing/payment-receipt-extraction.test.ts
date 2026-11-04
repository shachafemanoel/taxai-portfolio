import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractNetPaymentFromText,
  extractWithholdingTaxFromText,
} from '@/lib/ai/text-parser';

const woltReceiptText = `
קבלה (דוח על תשלומים) 116000106
סה״כ הכנסות: 652.43
אחוז ניכוי במקור: 5.00%
סכום הניכוי: -32.62
סכום ביניים: 619.81
סכום סופי לתשלום: 619.81
`;

test('Wolt payment receipt supplies withholding and final net payment', () => {
  assert.equal(extractWithholdingTaxFromText(woltReceiptText), 32.62);
  assert.equal(extractNetPaymentFromText(woltReceiptText), 619.81);
});

test('payment receipt extraction tolerates RTL OCR amount-before-label order', () => {
  const rtlOcr = `
    -32.62 :סכום הניכוי
    619.81 :סכום סופי לתשלום
  `;
  assert.equal(extractWithholdingTaxFromText(rtlOcr), 32.62);
  assert.equal(extractNetPaymentFromText(rtlOcr), 619.81);
});

test('payment receipt extraction tolerates reversed Hebrew PDF text', () => {
  const reversedPdfText = `
    -32.62 :יוכינה םוכס
    619.81 :םולשתל יפוס םוכס
  `;
  assert.equal(extractWithholdingTaxFromText(reversedPdfText), 32.62);
  assert.equal(extractNetPaymentFromText(reversedPdfText), 619.81);
});
