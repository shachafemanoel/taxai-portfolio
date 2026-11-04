/**
 * Tests for the deterministic classification rules (1–3) that do not invoke
 * the Gemini-backed canonicalClassifyRecord (rule 4).
 * Rule 4 is covered by the AI integration test suite.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyDocument } from '@/features/documents/classification-service';
import type { BusinessProfile } from '@/lib/documents/document-record';
import { WOLT_INCOME_INVOICE_TEXT } from './fixtures/wolt-income-invoice.js';
import { WOLT_PAYMENT_REPORT_TEXT } from './fixtures/wolt-payment-report.js';

const FREELANCER_PROFILE: BusinessProfile = {
  userId: 'user-1',
  taxId: '515887156',
  businessNameHe: 'עסק לדוגמה',
  businessNameEn: 'Example Business',
  defaultReportingMode: 'bimonthly',
};

test('rule 1 — payment report: classified by ניכוי במקור keyword', async () => {
  const result = await classifyDocument({
    pdfText: WOLT_PAYMENT_REPORT_TEXT,
    businessProfile: FREELANCER_PROFILE,
  });

  assert.equal(result.documentType, 'payment_report');
  assert.ok(result.confidence >= 0.9, `confidence ${result.confidence} should be ≥ 0.9`);
});

test('rule 1 — payment report takes priority over taxId match', async () => {
  const result = await classifyDocument({
    pdfText: WOLT_PAYMENT_REPORT_TEXT,
    businessProfile: FREELANCER_PROFILE,
    extractedFields: {
      issuerTaxId: '515887156', // would be income_invoice if rule 2 ran first
    },
  });

  assert.equal(result.documentType, 'payment_report');
});

test('rule 2 — income invoice: issuer taxId matches business owner', async () => {
  const result = await classifyDocument({
    pdfText: WOLT_INCOME_INVOICE_TEXT,
    businessProfile: FREELANCER_PROFILE,
    extractedFields: {
      issuerTaxId: '515887156',   // matches FREELANCER_PROFILE.taxId
      receiverTaxId: '123456782',
    },
  });

  assert.equal(result.documentType, 'income_invoice');
  assert.ok(result.confidence >= 0.9, `confidence ${result.confidence} should be ≥ 0.9`);
});

test('rule 2 — expense invoice: receiver taxId matches business owner', async () => {
  const result = await classifyDocument({
    pdfText: WOLT_INCOME_INVOICE_TEXT,
    businessProfile: FREELANCER_PROFILE,
    extractedFields: {
      issuerTaxId: '123456782',
      receiverTaxId: '515887156', // matches FREELANCER_PROFILE.taxId
    },
  });

  assert.equal(result.documentType, 'expense_invoice');
  assert.ok(result.confidence >= 0.9, `confidence ${result.confidence} should be ≥ 0.9`);
});

test('rule 3 — receipt: receipt keyword without invoice keyword', async () => {
  const result = await classifyDocument({
    pdfText: 'קבלה על תשלום 200 ₪ תודה רבה',
    businessProfile: null,
  });

  assert.equal(result.documentType, 'receipt');
});

test('fallback — unknown when no signals and no business profile', async () => {
  const result = await classifyDocument({
    pdfText: 'some random document text with no recognizable signals',
    businessProfile: null,
  });

  // Without a businessProfile, rule 4 (canonical classifier) is skipped → unknown
  assert.equal(result.documentType, 'unknown');
  assert.equal(result.confidence, 0);
});
