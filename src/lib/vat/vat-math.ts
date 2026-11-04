/**
 * Canonical VAT triple-consistency check: amount (net) + vat ≈ totalAmount.
 *
 * Every layer that judges whether an extracted document's amounts are
 * arithmetically consistent must use this module so the tolerance policy
 * lives in exactly one place.
 *
 * Two tolerance profiles exist historically:
 *  - STRICT  (±0.10 ILS floor)  — eligibility/report gates and sync review flags
 *  - LENIENT (±1.50 ILS floor)  — user-facing edit validation and AI critics,
 *    where OCR rounding noise on line items is expected
 * Both profiles additionally allow 1.5% of the total for large documents.
 */

export const VAT_TRIPLE_RELATIVE_TOLERANCE = 0.015;
export const VAT_TRIPLE_STRICT_ABS_TOLERANCE = 0.1;
export const VAT_TRIPLE_LENIENT_ABS_TOLERANCE = 1.5;

export function vatTripleTolerance(
  totalAmount: number,
  absTolerance: number = VAT_TRIPLE_STRICT_ABS_TOLERANCE,
): number {
  return Math.max(absTolerance, totalAmount * VAT_TRIPLE_RELATIVE_TOLERANCE);
}

/**
 * Returns true when |amount + vat − totalAmount| is within tolerance.
 * Does not check sign or positivity of the inputs — callers gate on
 * totalAmount > 0 according to their own rules.
 */
export function isVatTripleConsistent(
  amount: number,
  vat: number,
  totalAmount: number,
  absTolerance: number = VAT_TRIPLE_STRICT_ABS_TOLERANCE,
): boolean {
  return Math.abs(amount + vat - totalAmount) <= vatTripleTolerance(totalAmount, absTolerance);
}
