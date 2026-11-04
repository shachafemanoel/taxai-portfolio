/**
 * GET   /api/vat/deduction-config — per-user VAT deduction rules (with defaults)
 * PATCH /api/vat/deduction-config — update business type and/or per-category ratios
 *
 * Responses use the unified ApiEnvelope.
 */

import { z } from 'zod';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import {
  getDeductionConfig,
  updateDeductionConfig,
} from '@/lib/vat/deduction-config-repository';
import { KNOWN_DEDUCTION_CATEGORIES } from '@/lib/vat/category-types';

const patchSchema = z
  .object({
    business_type: z.enum(['osek_morshe', 'osek_patur']),
    rules: z.record(
      z.string().refine((key) => KNOWN_DEDUCTION_CATEGORIES.includes(key), {
        message: 'Unknown deduction category',
      }),
      z.object({ deductible_ratio: z.number().min(0).max(1) }).strict(),
    ),
  })
  .partial()
  .strict();

export const GET = withTaxContextEnvelope(async (context) => {
  return getDeductionConfig(context.userId);
});

export const PATCH = withTaxContextEnvelope(async (context, req) => {
  const patch = patchSchema.parse(await req.json());

  // Zod record values infer as optional; narrow to the required shape.
  const rules = patch.rules
    ? Object.fromEntries(
        Object.entries(patch.rules)
          .filter(([, v]) => typeof v?.deductible_ratio === 'number')
          .map(([k, v]) => [k, { deductible_ratio: v!.deductible_ratio! }]),
      )
    : undefined;

  return updateDeductionConfig(context.userId, {
    business_type: patch.business_type,
    rules,
  });
});
