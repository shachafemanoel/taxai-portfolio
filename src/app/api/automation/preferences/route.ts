/**
 * GET   /api/automation/preferences — current AutomationPreferences (defaults for new users)
 * PATCH /api/automation/preferences — update editable fields (strict Zod partial)
 *
 * Responses use the unified ApiEnvelope.
 */

import { z } from 'zod';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import {
  getAutomationPreferences,
  updateAutomationPreferences,
} from '@/lib/automation/preferences-repository';

const patchSchema = z
  .object({
    gmail_auto_import_enabled: z.boolean(),
    gmail_scan_frequency: z.enum(['daily', 'twice_daily', 'weekly']),
    gmail_sender_allowlist: z.array(z.string().trim().min(1)).max(100),
    auto_draft_vat_report: z.boolean(),
    notify_email: z.boolean(),
  })
  .partial()
  .strict();

export const GET = withTaxContextEnvelope(async (context) => {
  return getAutomationPreferences(context.userId);
});

export const PATCH = withTaxContextEnvelope(async (context, req) => {
  const patch = patchSchema.parse(await req.json());
  return updateAutomationPreferences(context.userId, patch);
});
