/**
 * Per-user automated Gmail import with idempotency and watermark tracking.
 *
 * Used by /api/cron/gmail-hunt. Opt-in: users must enable
 * gmail_auto_import_enabled in their AutomationPreferences.
 */

import {
  getAutomationPreferences,
  updateWatermark,
} from './preferences-repository';
import { startRun, finishRun, recordSkippedRun } from './run-repository';
import {
  AutomationRun,
  AutomationPreferences,
  AutomationRunTrigger,
  EMPTY_RUN_STATS,
} from './types';
import {
  scanIncrementally,
  type IncrementalScanResult,
} from '@/lib/services/gmail-scan-service';
import { importInvoicesFromGmail } from '@/lib/gmail/import';

export interface GmailAutoImportDeps {
  getPreferences: (userId: string) => Promise<AutomationPreferences>;
  scan: (userId: string, prefs: AutomationPreferences) => Promise<IncrementalScanResult>;
  importMessages: (
    userId: string,
    messageIds: string[],
    window: { start: Date; end: Date },
  ) => Promise<{ total: number; processed: number; errors: number }>;
  persistWatermark: (
    userId: string,
    watermark: { history_id?: string | null; internal_date?: number | null },
  ) => Promise<void>;
  runs: {
    start: typeof startRun;
    finish: typeof finishRun;
    skip: typeof recordSkippedRun;
  };
}

const defaultDeps: GmailAutoImportDeps = {
  getPreferences: getAutomationPreferences,
  scan: (userId, prefs) => scanIncrementally(userId, prefs),
  importMessages: async (userId, messageIds, window) => {
    const results = await importInvoicesFromGmail(
      undefined,
      userId,
      window.start,
      window.end,
      undefined,
      messageIds,
    );
    return results;
  },
  persistWatermark: updateWatermark,
  runs: { start: startRun, finish: finishRun, skip: recordSkippedRun },
};

/** `am` before 12:00 UTC, `pm` after — twice_daily gets both slots, daily only am. */
export function currentSlot(now: Date): 'am' | 'pm' {
  return now.getUTCHours() < 12 ? 'am' : 'pm';
}

export function idempotencyKeyFor(userId: string, now: Date, slot: 'am' | 'pm'): string {
  const day = now.toISOString().slice(0, 10);
  return `gmail_import:${userId}:${day}:${slot}`;
}

export type GmailAutoImportOutcome =
  | { status: 'skipped'; reason: string; run: AutomationRun | null }
  | { status: 'already_ran' }
  | { status: 'succeeded' | 'failed'; run: AutomationRun };

export async function runGmailAutoImport(
  userId: string,
  trigger: AutomationRunTrigger = 'cron',
  deps: GmailAutoImportDeps = defaultDeps,
  now: Date = new Date(),
): Promise<GmailAutoImportOutcome> {
  const prefs = await deps.getPreferences(userId);
  const slot = currentSlot(now);
  const key = idempotencyKeyFor(userId, now, slot);

  if (!prefs.gmail_auto_import_enabled) {
    const run = await deps.runs.skip(userId, 'gmail_import', trigger, key, 'auto import disabled');
    return { status: 'skipped', reason: 'auto import disabled', run };
  }

  // Frequency gating (cron fires more often than some users want).
  if (trigger === 'cron') {
    if (prefs.gmail_scan_frequency === 'daily' && slot !== 'am') {
      return { status: 'skipped', reason: 'daily frequency runs in the am slot only', run: null };
    }
    if (prefs.gmail_scan_frequency === 'weekly' && now.getUTCDay() !== 1) {
      return { status: 'skipped', reason: 'weekly frequency runs on Mondays only', run: null };
    }
  }

  const run = await deps.runs.start(userId, 'gmail_import', trigger, key);
  if (!run) return { status: 'already_ran' };

  try {
    const scan = await deps.scan(userId, prefs);
    const stats = { ...EMPTY_RUN_STATS, documents_found: scan.message_ids.length };

    if (scan.message_ids.length > 0) {
      const sinceMs =
        prefs.gmail_last_scanned_internal_date ?? now.getTime() - 60 * 24 * 60 * 60 * 1000;
      const results = await deps.importMessages(userId, scan.message_ids, {
        start: new Date(sinceMs),
        end: now,
      });
      stats.documents_imported = results.processed;
      stats.documents_skipped = Math.max(0, results.total - results.processed - results.errors);
      stats.errors = results.errors;
    }

    await deps.runs.finish(userId, run.id, 'succeeded', stats);
    // Advance the watermark only after a fully successful run.
    await deps.persistWatermark(userId, {
      history_id: scan.new_history_id,
      internal_date: scan.new_internal_date,
    });
    return { status: 'succeeded', run: { ...run, status: 'succeeded', stats } };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await deps.runs.finish(userId, run.id, 'failed', { ...EMPTY_RUN_STATS, errors: 1 }, message);
    return { status: 'failed', run: { ...run, status: 'failed', error_message: message } };
  }
}
