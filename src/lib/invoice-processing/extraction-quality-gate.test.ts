import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateExtractionQuality } from '@/lib/invoice-processing/extraction-quality-gate';
import type { NormalizedInvoice } from '@/lib/invoice-processing/types';

function baseInvoice(overrides: Partial<NormalizedInvoice> = {}): NormalizedInvoice {
  return {
    documentType: 'invoice',
    language: 'he',
    supplierName: 'Acme',
    issuerName: null,
    recipientName: null,
    recipientTaxId: null,
    invoiceNumber: '1',
    invoiceDate: '2026-03-01',
    currency: 'ILS',
    subtotal: 100,
    taxAmount: 18,
    totalAmount: 118,
    withholdingTax: null,
    issuerTaxId: null,
    category: null,
    serviceDescription: null,
    paymentDetails: null,
    lineItems: [],
    branch: null,
    address: null,
    confidence: { ocr: 0.9, postProcess: 0.9 },
    issues: [],
    isIncome: false,
    ...overrides,
  };
}

test('evaluateExtractionQuality returns ACCEPTED for complete consistent ILS invoice', () => {
  const { decision, reasons } = evaluateExtractionQuality(baseInvoice());
  assert.equal(decision, 'ACCEPTED');
  assert.equal(reasons.length, 0);
});

test('evaluateExtractionQuality requests OpenAI fallback when totals inconsistent', () => {
  const { decision } = evaluateExtractionQuality(
    baseInvoice({ subtotal: 10, taxAmount: 18, totalAmount: 118 }),
  );
  assert.equal(decision, 'FALLBACK_TO_OPENAI');
});

test('evaluateExtractionQuality requests OpenAI when party name missing', () => {
  const { decision } = evaluateExtractionQuality(baseInvoice({ supplierName: null }));
  assert.equal(decision, 'FALLBACK_TO_OPENAI');
});
