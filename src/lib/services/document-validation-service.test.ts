import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentValidationService } from '@/lib/services/document-validation-service';
import type { NormalizedInvoice } from '@/lib/invoice-processing/types';

const baseInvoice: NormalizedInvoice = {
  documentType: 'invoice',
  language: 'he',
  supplierName: 'ACME',
  issuerName: 'ACME',
  recipientName: null,
  recipientTaxId: null,
  invoiceNumber: '123',
  invoiceDate: '2026-04-01',
  currency: 'ILS',
  subtotal: 100,
  taxAmount: 18,
  totalAmount: 118,
  withholdingTax: null,
  issuerTaxId: null,
  category: null,
  branch: null,
  address: null,
  lineItems: [],
  serviceDescription: null,
  paymentDetails: null,
  confidence: { ocr: 0.9, postProcess: 0.9 },
  issues: [],
  isIncome: false,
};

test('DocumentValidationService returns VALID when invoice is complete', async () => {
  const service = new DocumentValidationService({
    validate: async () => ({
      validation: { status: 'approved', issues: [], warnings: [] },
      missing: { totalAmount: false, invoiceNumber: false },
      duplicateWarning: null,
      hintInvoiceNumber: null,
    }),
  } as any);

  const result = await service.validate({ userId: 'u1', kind: 'expense', invoice: baseInvoice });
  assert.equal(result.status, 'VALID');
});

test('DocumentValidationService maps duplicate warning to DUPLICATE_SUSPECTED', async () => {
  const service = new DocumentValidationService({
    validate: async () => ({
      validation: { status: 'needs_review', issues: [], warnings: [{ code: 'near_duplicate', message: 'dup' }] },
      missing: { totalAmount: false, invoiceNumber: false },
      duplicateWarning: 'dup',
      hintInvoiceNumber: null,
    }),
  } as any);

  const result = await service.validate({ userId: 'u1', kind: 'expense', invoice: baseInvoice });
  assert.equal(result.status, 'DUPLICATE_SUSPECTED');
  assert.ok(result.reasons.includes('DUPLICATE_SUSPECTED'));
});
