/**
 * GET  /api/settings/expected-documents     — List all expected document rules
 * POST /api/settings/expected-documents     — Create a new rule
 *
 * Rules are stored as a JSON array in users/{userId}/meta/settings.expectedDocumentRules.
 * POST /api/settings/expected-documents/suggest  (existing) — AI-powered suggestions
 * PUT/DELETE /api/settings/expected-documents/[ruleId]       — Per-rule management
 */

import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { getSettingsFirebase, upsertSettingsFirebase } from '@/lib/firebase/app-data';
import {
  sanitizeExpectedDocumentRules,
  type ExpectedDocumentRule,
} from '@/lib/expected-documents';
import { randomUUID } from 'crypto';

async function getActiveRules(userId: string): Promise<ExpectedDocumentRule[]> {
  const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
  return sanitizeExpectedDocumentRules(settings?.expectedDocumentRules);
}

async function saveRules(userId: string, rules: ExpectedDocumentRule[]): Promise<void> {
  await upsertSettingsFirebase(userId, { expectedDocumentRules: rules });
}

// ── GET: list all rules ────────────────────────────────────────────────────────
export const GET = withTaxContextEnvelope(async (context, req) => {
  const url = new URL(req.url);
  const statusFilter = url.searchParams.get('status'); // "active" | "suggested" | "dismissed"

  let rules = await getActiveRules(context.userId);
  if (statusFilter) {
    rules = rules.filter((r) => r.status === statusFilter);
  }

  return { rules, total: rules.length };
});

// ── POST: create a new rule ────────────────────────────────────────────────────
export const POST = withTaxContextEnvelope(async (context, req) => {
  const body = await req.json();

  // Validate required fields
  const side = body.side === 'income' ? 'income' : body.side === 'expense' ? 'expense' : null;
  const cadence =
    body.cadence === 'monthly' ? 'monthly' : body.cadence === 'weekly' ? 'weekly' : null;
  const label = typeof body.label === 'string' ? body.label.trim() : '';

  if (!side || !cadence || !label) {
    throw httpError(
      'validation_error',
      'side (income|expense), cadence (monthly|weekly), and label are required',
      400,
    );
  }

  const newRule: ExpectedDocumentRule = {
    id: randomUUID(),
    status: 'active',
    source: 'manual',
    side,
    cadence,
    label,
    matchers: {
      senderNames: Array.isArray(body.senderNames) ? body.senderNames.filter(Boolean) : [],
      senderEmails: Array.isArray(body.senderEmails) ? body.senderEmails.filter(Boolean) : [],
      categories: Array.isArray(body.categories) ? body.categories.filter(Boolean) : [],
      keywords: Array.isArray(body.keywords) ? body.keywords.filter(Boolean) : [],
    },
    expectedCount: typeof body.expectedCount === 'number' ? body.expectedCount : 1,
    notes: typeof body.notes === 'string' ? body.notes : undefined,
  };

  const rules = await getActiveRules(context.userId);
  rules.push(newRule);
  await saveRules(context.userId, rules);

  return { rule: newRule };
});
