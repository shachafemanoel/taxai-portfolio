import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFilingDeadlines, calculateInputVat } from '@/lib/vat/calculator';

test('calculateFilingDeadlines returns 15/19/23 of following month', () => {
  const deadlines = calculateFilingDeadlines('2026-01-02');

  assert.equal(deadlines.manual.toISOString().slice(0, 10), '2026-03-15');
  assert.equal(deadlines.online.toISOString().slice(0, 10), '2026-03-19');
  assert.equal(deadlines.detailedPayment.toISOString().slice(0, 10), '2026-03-23');
});

test('calculateInputVat prefers precomputed deductibleVat when present', () => {
  const result = calculateInputVat([
    {
      id: '1',
      date: new Date('2026-01-10T00:00:00.000Z'),
      amount: 1000,
      vat: 180,
      totalAmount: 1180,
      type: 'standard',
      category: 'office',
      description: 'ציוד משרדי',
      deductibleVat: 0,
    },
    {
      id: '2',
      date: new Date('2026-01-11T00:00:00.000Z'),
      amount: 500,
      vat: 90,
      totalAmount: 590,
      type: 'standard',
      category: 'fuel',
      description: 'דלק',
      deductibleVat: 60,
    },
  ]);

  assert.equal(result.inputVatClaimed, 60);
});

// ── C2: per-user deduction rules (optional param) ─────────────────────────────

import { calculateInputVat as calcInput } from '@/lib/vat/calculator';
import { toCalculatorRules, defaultRulesFor } from '@/lib/vat/category-types';

test('calculateInputVat with config equal to defaults matches the no-config result', () => {
  const purchases = [
    { id: 'p1', type: 'standard', amount: 100, vat: 18, totalAmount: 118, category: 'vehicle', date: new Date() },
    { id: 'p2', type: 'standard', amount: 50, vat: 9, totalAmount: 59, category: 'office', date: new Date() },
    { id: 'p3', type: 'standard', amount: 30, vat: 5.4, totalAmount: 35.4, category: 'food', date: new Date() },
  ] as never[];

  const withoutConfig = calcInput(purchases);
  const withDefaultConfig = calcInput(
    purchases,
    toCalculatorRules({
      business_type: 'osek_morshe',
      rules: defaultRulesFor('osek_morshe'),
      updated_at: new Date().toISOString(),
    }),
  );

  assert.deepEqual(withDefaultConfig, withoutConfig);
});

test('calculateInputVat applies a custom vehicle ratio of 0.5', () => {
  const purchases = [
    { id: 'p1', type: 'standard', amount: 100, vat: 18, totalAmount: 118, category: 'vehicle', date: new Date() },
  ] as never[];

  const result = calcInput(
    purchases,
    toCalculatorRules({
      business_type: 'osek_morshe',
      rules: { vehicle: { deductible_ratio: 0.5 } },
      updated_at: new Date().toISOString(),
    }),
  );

  assert.equal(result.inputVatClaimed, 9); // 18 * 0.5
});

test('calculateInputVat with osek_patur rules deducts nothing', () => {
  const purchases = [
    { id: 'p1', type: 'standard', amount: 100, vat: 18, totalAmount: 118, category: 'office', date: new Date() },
  ] as never[];

  const result = calcInput(
    purchases,
    toCalculatorRules({
      business_type: 'osek_patur',
      rules: defaultRulesFor('osek_patur'),
      updated_at: new Date().toISOString(),
    }),
  );

  assert.equal(result.inputVatClaimed, 0);
});
