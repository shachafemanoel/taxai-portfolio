/**
 * Category audit trail + per-business deduction rule configuration.
 *
 * Firestore: users/{uid}/meta/vatDeductionConfig (single doc; absent ⇒ code defaults).
 * Document category changes are stored as a `category_history` array on
 * invoice/expense docs.
 */

import { VAT_DEDUCTION_RULES, type DeductionRule } from './types';

export interface CategoryHistoryEntry {
  from_category: string;
  to_category: string;
  changed_by: 'ai' | 'user';
  changed_at: string;
  reason: string | null;
}

export type DeductionBusinessType = 'osek_morshe' | 'osek_patur';

export interface DeductionRuleOverride {
  deductible_ratio: number;
}

export interface VatDeductionConfig {
  business_type: DeductionBusinessType;
  /** Keyed by canonical expense category (same keys as VAT_DEDUCTION_RULES). */
  rules: Record<string, DeductionRuleOverride>;
  updated_at: string;
}

export const KNOWN_DEDUCTION_CATEGORIES = Object.keys(VAT_DEDUCTION_RULES);

/**
 * Defaults per business type:
 *  - osek_morshe: today's hardcoded VAT_DEDUCTION_RULES ratios.
 *  - osek_patur: all 0 — an osek patur cannot deduct input VAT.
 */
export function defaultRulesFor(
  businessType: DeductionBusinessType,
): Record<string, DeductionRuleOverride> {
  const rules: Record<string, DeductionRuleOverride> = {};
  for (const [category, rule] of Object.entries(VAT_DEDUCTION_RULES)) {
    rules[category] = {
      deductible_ratio: businessType === 'osek_patur' ? 0 : rule.deductibleRatio,
    };
  }
  return rules;
}

/**
 * Converts a VatDeductionConfig to the Record<string, DeductionRule> shape
 * consumed by calculateInputVat. Categories missing from the config keep
 * their code defaults (for the business type).
 */
export function toCalculatorRules(config: VatDeductionConfig): Record<string, DeductionRule> {
  const merged = { ...defaultRulesFor(config.business_type), ...config.rules };
  const calculatorRules: Record<string, DeductionRule> = {};
  for (const [category, override] of Object.entries(merged)) {
    const base = VAT_DEDUCTION_RULES[category];
    calculatorRules[category] = {
      category,
      deductibleRatio: override.deductible_ratio,
      notes: base?.notes ?? '',
    };
  }
  return calculatorRules;
}
