import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExpenseVatAssessment,
  isAllocationNumberRequired,
  summarizeExpenseVatReadiness,
} from '@/lib/vat/expense-vat-assessment';

test('allocation number thresholds switch in January and June 2026', () => {
  assert.equal(isAllocationNumberRequired(new Date('2025-12-31T12:00:00.000Z'), 15000), false);
  assert.equal(isAllocationNumberRequired(new Date('2026-01-15T12:00:00.000Z'), 9999), false);
  assert.equal(isAllocationNumberRequired(new Date('2026-01-15T12:00:00.000Z'), 10000), true);
  assert.equal(isAllocationNumberRequired(new Date('2026-06-15T12:00:00.000Z'), 5000), true);
});

test('buildExpenseVatAssessment blocks large 2026 invoice without allocation number', () => {
  const assessment = buildExpenseVatAssessment({
    date: new Date('2026-06-15T12:00:00.000Z'),
    totalAmount: 5900,
    vat: 900,
    category: 'office',
    documentType: 'tax_invoice',
    supplierTaxId: '520044078',
    currency: 'ILS',
  });

  assert.equal(assessment.claimEligibility, 'needs_review');
  assert.equal(assessment.deductibleVat, 0);
  assert.equal(assessment.blockedVat, 900);
  assert.equal(assessment.allocationNumberRequired, true);
});

test('summarizeExpenseVatReadiness separates claim-ready and blocked VAT', () => {
  const summary = summarizeExpenseVatReadiness([
    {
      id: 'exp-1',
      description: 'משרד',
      vatMeta: {
        claimEligibility: 'claimable',
        deductibilityRatio: 1,
        deductibleVat: 180,
        blockedVat: 0,
        isRecognizedTaxInvoice: true,
        allocationNumberRequired: false,
        allocationNumberPresent: false,
        deductionRule: 'Fully deductible',
        reviewReasons: [],
        splitAllocations: [],
      },
    },
    {
      id: 'exp-2',
      description: 'חשבונית גדולה',
      vatMeta: {
        claimEligibility: 'needs_review',
        deductibilityRatio: 1,
        deductibleVat: 0,
        blockedVat: 90,
        isRecognizedTaxInvoice: true,
        allocationNumberRequired: true,
        allocationNumberPresent: false,
        deductionRule: 'Fully deductible',
        reviewReasons: ['נדרש מספר הקצאה לצורך ניכוי מע"מ תשומות'],
        splitAllocations: [],
      },
    },
  ]);

  assert.equal(summary.claimReadyInputVat, 180);
  assert.equal(summary.blockedInputVat, 90);
  assert.equal(summary.blockedExpenseCount, 1);
  assert.equal(summary.blockedExpenses[0]?.expenseId, 'exp-2');
});
