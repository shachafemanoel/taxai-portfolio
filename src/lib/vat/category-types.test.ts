import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultRulesFor,
  toCalculatorRules,
  KNOWN_DEDUCTION_CATEGORIES,
} from '@/lib/vat/category-types';
import { VAT_DEDUCTION_RULES } from '@/lib/vat/types';

test('osek_morshe defaults exactly match the hardcoded VAT_DEDUCTION_RULES ratios', () => {
  const defaults = defaultRulesFor('osek_morshe');
  for (const [category, rule] of Object.entries(VAT_DEDUCTION_RULES)) {
    assert.equal(defaults[category].deductible_ratio, rule.deductibleRatio, category);
  }
  assert.equal(defaults.vehicle.deductible_ratio, 2 / 3);
  assert.equal(defaults.food.deductible_ratio, 0);
  assert.equal(defaults.office.deductible_ratio, 1);
});

test('osek_patur defaults are all zero (no input VAT deduction)', () => {
  const defaults = defaultRulesFor('osek_patur');
  for (const category of KNOWN_DEDUCTION_CATEGORIES) {
    assert.equal(defaults[category].deductible_ratio, 0, category);
  }
});

test('toCalculatorRules applies overrides and keeps defaults for the rest', () => {
  const rules = toCalculatorRules({
    business_type: 'osek_morshe',
    rules: { vehicle: { deductible_ratio: 0.5 } },
    updated_at: new Date().toISOString(),
  });

  assert.equal(rules.vehicle.deductibleRatio, 0.5);
  assert.equal(rules.office.deductibleRatio, 1);
  assert.equal(rules.food.deductibleRatio, 0);
  assert.equal(rules.other.deductibleRatio, 1);
});
