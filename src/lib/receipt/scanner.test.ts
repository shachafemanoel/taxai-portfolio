import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReceiptAnalysisFromParsed } from '@/lib/receipt/scanner';

test('buildReceiptAnalysisFromParsed marks plain receipts as not claimable', async () => {
  const result = await buildReceiptAnalysisFromParsed({
    documentType: 'receipt',
    merchant: {
      nameHe: 'קפה קטן',
    },
    date: '2026-03-08',
    items: [
      { description: 'קפה', quantity: 1, unitPrice: 20, total: 20 },
    ],
    subtotal: 20,
    vatRate: 0.18,
    vatAmount: 3.6,
    total: 23.6,
    currency: 'ILS',
    payment: { method: 'credit_card', installments: 1 },
    confidence: 0.91,
  });

  assert.equal(result.claimEligibility, 'not_claimable');
  assert.equal(result.deductibleVat, 0);
  assert.match(result.reviewReasons.join(' '), /חשבונית מס/);
});

test('buildReceiptAnalysisFromParsed detects mixed gas-station categories', async () => {
  const result = await buildReceiptAnalysisFromParsed({
    documentType: 'tax_invoice',
    merchant: {
      nameHe: 'סונול הרצליה',
      vatRegistration: '123456782',
    },
    documentNumber: '9911',
    date: '2026-03-08',
    items: [
      { description: 'תדלוק 95', quantity: 1, unitPrice: 200, total: 200 },
      { description: 'מים מינרליים', quantity: 1, unitPrice: 29.78, total: 29.78 },
    ],
    subtotal: 229.78,
    vatRate: 0.18,
    vatAmount: 41.36,
    total: 271.14,
    currency: 'ILS',
    payment: { method: 'credit_card', installments: 1 },
    confidence: 0.94,
  });

  assert.equal(result.claimEligibility, 'claimable');
  assert.equal(result.vatMeta.splitAllocations.length, 2);
  assert.ok(result.deductibilityRatio > 0.66);
  assert.equal(result.blockedVat, 0);
});

test('buildReceiptAnalysisFromParsed blocks future dated supplier invoice for review', async () => {
  const nextYear = new Date();
  nextYear.setUTCFullYear(nextYear.getUTCFullYear() + 1);
  const result = await buildReceiptAnalysisFromParsed({
    documentType: 'tax_invoice_receipt',
    merchant: {
      nameHe: 'אופיס דיפו',
      vatRegistration: '123456789',
    },
    date: nextYear.toISOString().slice(0, 10),
    items: [
      { description: 'מחברת', quantity: 1, unitPrice: 100, total: 100 },
    ],
    subtotal: 100,
    vatRate: 0.18,
    vatAmount: 18,
    total: 118,
    currency: 'ILS',
    payment: { method: 'credit_card', installments: 1 },
    confidence: 0.93,
  });

  assert.equal(result.claimEligibility, 'needs_review');
  assert.ok(result.blockedVat > 0);
  assert.match(result.reviewReasons.join(' '), /תאריך/);
});

test('restaurant tax invoice keeps deductible VAT at zero by category rule', async () => {
  const result = await buildReceiptAnalysisFromParsed({
    documentType: 'tax_invoice_receipt',
    merchant: {
      nameHe: 'מסעדת העסקית',
      vatRegistration: '520044078',
    },
    date: '2026-02-15',
    items: [
      { description: 'ארוחה עסקית', quantity: 1, unitPrice: 100, total: 100 },
    ],
    subtotal: 100,
    vatRate: 0.18,
    vatAmount: 18,
    total: 118,
    currency: 'ILS',
    payment: { method: 'credit_card', installments: 1 },
    confidence: 0.88,
  });

  assert.equal(result.category, 'food');
  assert.equal(result.deductibleVat, 0);
  assert.equal(result.blockedVat, 0);
});
