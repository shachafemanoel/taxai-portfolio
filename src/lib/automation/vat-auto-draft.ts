import { appendAutomationNotificationFirebase } from '@/lib/firebase/automation-log-repository';
import { markDraftReady, sessionVatPeriod } from '@/lib/session/tax-session-service';
import { generateVatReport } from '@/lib/vat/service';
import { getAutomationPreferences } from './preferences-repository';
import { finishRun, recordSkippedRun, startRun } from './run-repository';
import {
  AutomationPreferences,
  AutomationRun,
  AutomationRunTrigger,
  EMPTY_RUN_STATS,
} from './types';

export interface VatAutoDraftSession {
  id: string;
  businessId?: string | null;
  periodStart: Date;
  periodEnd: Date;
}

export interface VatAutoDraftDeps {
  getPreferences: (userId: string) => Promise<AutomationPreferences>;
  generateReport: typeof generateVatReport;
  markReady: typeof markDraftReady;
  notify: (
    userId: string,
    data: {
      type: string;
      title: string;
      body: string;
      channel: 'in_app' | 'email' | 'both';
      metadata?: Record<string, unknown>;
    },
  ) => Promise<unknown>;
  runs: {
    start: typeof startRun;
    finish: typeof finishRun;
    skip: typeof recordSkippedRun;
  };
}

const defaultDeps: VatAutoDraftDeps = {
  getPreferences: getAutomationPreferences,
  generateReport: generateVatReport,
  markReady: markDraftReady,
  notify: appendAutomationNotificationFirebase,
  runs: { start: startRun, finish: finishRun, skip: recordSkippedRun },
};

export function vatDraftIdempotencyKey(userId: string, period: string): string {
  return `vat_draft:${userId}:${period}`;
}

export type VatAutoDraftOutcome =
  | { status: 'skipped'; reason: string; run: AutomationRun | null; period: string }
  | { status: 'already_ran'; period: string }
  | { status: 'succeeded' | 'failed'; run: AutomationRun; period: string; snapshot_id?: string };

export async function runVatAutoDraft(
  userId: string,
  session: VatAutoDraftSession,
  trigger: AutomationRunTrigger = 'cron',
  deps: VatAutoDraftDeps = defaultDeps,
): Promise<VatAutoDraftOutcome> {
  const period = sessionVatPeriod({ periodStart: session.periodStart });
  const key = vatDraftIdempotencyKey(userId, period);
  const prefs = await deps.getPreferences(userId);

  if (!prefs.auto_draft_vat_report) {
    const run = await deps.runs.skip(userId, 'vat_draft', trigger, key, 'auto VAT draft disabled');
    return { status: 'skipped', reason: 'auto VAT draft disabled', run, period };
  }

  const run = await deps.runs.start(userId, 'vat_draft', trigger, key);
  if (!run) return { status: 'already_ran', period };

  try {
    const result = await deps.generateReport(userId, period, 0, {
      taxSessionId: session.id,
      periodStart: session.periodStart.toISOString(),
      periodEnd: session.periodEnd.toISOString(),
    });

    if (!result.validation.valid) {
      const message = result.validation.errors.join('; ') || 'VAT report validation failed';
      await deps.runs.finish(
        userId,
        run.id,
        'skipped',
        { ...EMPTY_RUN_STATS, errors: result.validation.errors.length },
        message,
      );
      return {
        status: 'skipped',
        reason: message,
        run: { ...run, status: 'skipped', error_message: message },
        period,
      };
    }

    await deps.markReady(
      { userId, business: { businessId: session.businessId || userId, country: 'IL' } },
      session.id,
      result.snapshotId,
    );

    const stats = { ...EMPTY_RUN_STATS, documents_imported: 1 };
    await deps.runs.finish(userId, run.id, 'succeeded', stats);
    await deps.notify(userId, {
      type: 'vat_draft_ready',
      title: 'דוח מע״מ מוכן לאישור',
      body: `טיוטת דוח המע״מ לתקופה ${period} מוכנה לבדיקה ואישור.`,
      channel: prefs.notify_email ? 'both' : 'in_app',
      metadata: {
        tax_session_id: session.id,
        period,
        snapshot_id: result.snapshotId,
      },
    });

    return {
      status: 'succeeded',
      run: { ...run, status: 'succeeded', stats },
      period,
      snapshot_id: result.snapshotId,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await deps.runs.finish(userId, run.id, 'failed', { ...EMPTY_RUN_STATS, errors: 1 }, message);
    return { status: 'failed', run: { ...run, status: 'failed', error_message: message }, period };
  }
}
