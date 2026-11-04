/**
 * PUT    /api/settings/expected-documents/[ruleId]  — Update rule (label, status, matchers…)
 * DELETE /api/settings/expected-documents/[ruleId]  — Remove rule permanently
 *
 * Common use-cases:
 *  - Activate a suggested rule:  PUT { status: "active" }
 *  - Dismiss a suggestion:       PUT { status: "dismissed" }
 *  - Edit matchers/label:        PUT { label: "...", senderNames: [...] }
 *  - Delete:                     DELETE
 */

import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { getSettingsFirebase, upsertSettingsFirebase } from '@/lib/firebase/app-data';
import {
  sanitizeExpectedDocumentRules,
  type ExpectedDocumentRule,
} from '@/lib/expected-documents';

async function getActiveRules(userId: string): Promise<ExpectedDocumentRule[]> {
  const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
  return sanitizeExpectedDocumentRules(settings?.expectedDocumentRules);
}

async function saveRules(userId: string, rules: ExpectedDocumentRule[]): Promise<void> {
  await upsertSettingsFirebase(userId, { expectedDocumentRules: rules });
}

// ── PUT: update a rule ─────────────────────────────────────────────────────────
export const PUT = withTaxContextEnvelope(async (context, req, routeContext) => {
  const { ruleId } = await routeContext!.params;
  const body = await req.json();
  const rules = await getActiveRules(context.userId);
  const idx = rules.findIndex((r) => r.id === ruleId);

  if (idx === -1) {
    throw httpError('not_found', 'Rule not found', 404);
  }

  const existing = rules[idx];
  const updated: ExpectedDocumentRule = {
    ...existing,
    // Allow updating these fields
    ...(body.label !== undefined && typeof body.label === 'string'
      ? { label: body.label.trim() }
      : {}),
    ...(body.status === 'active' || body.status === 'dismissed' || body.status === 'suggested'
      ? { status: body.status }
      : {}),
    ...(body.cadence === 'monthly' || body.cadence === 'weekly'
      ? { cadence: body.cadence }
      : {}),
    ...(body.expectedCount !== undefined && typeof body.expectedCount === 'number'
      ? { expectedCount: body.expectedCount }
      : {}),
    ...(body.notes !== undefined ? { notes: String(body.notes) } : {}),
    matchers: {
      senderNames: Array.isArray(body.senderNames)
        ? body.senderNames.filter(Boolean)
        : existing.matchers.senderNames,
      senderEmails: Array.isArray(body.senderEmails)
        ? body.senderEmails.filter(Boolean)
        : existing.matchers.senderEmails,
      categories: Array.isArray(body.categories)
        ? body.categories.filter(Boolean)
        : existing.matchers.categories,
      keywords: Array.isArray(body.keywords)
        ? body.keywords.filter(Boolean)
        : existing.matchers.keywords,
    },
  };

  rules[idx] = updated;
  await saveRules(context.userId, rules);
  return { rule: updated };
});

// ── DELETE: remove a rule ─────────────────────────────────────────────────────
export const DELETE = withTaxContextEnvelope(async (context, _req, routeContext) => {
  const { ruleId } = await routeContext!.params;
  const rules = await getActiveRules(context.userId);
  const filtered = rules.filter((r) => r.id !== ruleId);

  if (filtered.length === rules.length) {
    throw httpError('not_found', 'Rule not found', 404);
  }

  await saveRules(context.userId, filtered);
  return { deleted: true };
});
