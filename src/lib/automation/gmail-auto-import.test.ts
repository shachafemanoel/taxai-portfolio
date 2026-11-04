import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runGmailAutoImport,
  idempotencyKeyFor,
  currentSlot,
  type GmailAutoImportDeps,
} from '@/lib/automation/gmail-auto-import';
import {
  DEFAULT_AUTOMATION_PREFERENCES,
  EMPTY_RUN_STATS,
  type AutomationRun,
  type AutomationPreferences,
} from '@/lib/automation/types';

function makeDeps(overrides: {
  prefs?: Partial<AutomationPreferences>;
  messageIds?: string[];
  importResult?: { total: number; processed: number; errors: number };
  failScan?: boolean;
}) {
  const runsStore = new Map<string, AutomationRun>();
  const watermarks: Array<{ history_id?: string | null; internal_date?: number | null }> = [];
  let runCounter = 0;

  const deps: GmailAutoImportDeps = {
    getPreferences: async () => ({ ...DEFAULT_AUTOMATION_PREFERENCES, ...overrides.prefs }),
    scan: async () => {
      if (overrides.failScan) throw new Error('scan exploded');
      return {
        message_ids: overrides.messageIds ?? [],
        new_history_id: 'h-new',
        new_internal_date: 12345,
      };
    },
    importMessages: async () =>
      overrides.importResult ?? { total: 0, processed: 0, errors: 0 },
    persistWatermark: async (_uid, watermark) => void watermarks.push(watermark),
    runs: {
      start: async (_uid, type, trigger, idempotencyKey) => {
        const existing = [...runsStore.values()].find(
          (r) =>
            r.idempotency_key === idempotencyKey &&
            (r.status === 'running' || r.status === 'succeeded'),
        );
        if (existing) return null;
        const run: AutomationRun = {
          id: `run_${++runCounter}`,
          type,
          status: 'running',
          trigger,
          idempotency_key: idempotencyKey,
          started_at: new Date().toISOString(),
          finished_at: null,
          stats: { ...EMPTY_RUN_STATS },
          error_message: null,
        };
        runsStore.set(run.id, run);
        return run;
      },
      finish: async (_uid, runId, status, stats, errorMessage) => {
        const run = runsStore.get(runId)!;
        runsStore.set(runId, {
          ...run,
          status,
          stats,
          error_message: errorMessage ?? null,
          finished_at: new Date().toISOString(),
        });
      },
      skip: async (_uid, type, trigger, idempotencyKey, reason) => {
        const run: AutomationRun = {
          id: `run_${++runCounter}`,
          type,
          status: 'skipped',
          trigger,
          idempotency_key: idempotencyKey,
          started_at: new Date().toISOString(),
          finished_at: new Date().toISOString(),
          stats: { ...EMPTY_RUN_STATS },
          error_message: reason,
        };
        runsStore.set(run.id, run);
        return run;
      },
    },
  };

  return { deps, runsStore, watermarks };
}

const morning = new Date('2026-06-08T06:00:00Z'); // a Monday, am slot

test('disabled preference records a skipped run', async () => {
  const { deps, runsStore, watermarks } = makeDeps({});
  const outcome = await runGmailAutoImport('u1', 'cron', deps, morning);

  assert.equal(outcome.status, 'skipped');
  assert.equal([...runsStore.values()][0].status, 'skipped');
  assert.equal(watermarks.length, 0);
});

test('same-day duplicate invocation is deduped via idempotency key', async () => {
  const { deps, runsStore } = makeDeps({
    prefs: { gmail_auto_import_enabled: true },
    messageIds: ['m1'],
    importResult: { total: 1, processed: 1, errors: 0 },
  });

  const first = await runGmailAutoImport('u1', 'cron', deps, morning);
  assert.equal(first.status, 'succeeded');

  const second = await runGmailAutoImport('u1', 'cron', deps, morning);
  assert.equal(second.status, 'already_ran');
  assert.equal([...runsStore.values()].filter((r) => r.status === 'succeeded').length, 1);
});

test('successful run advances the watermark and records stats', async () => {
  const { deps, runsStore, watermarks } = makeDeps({
    prefs: { gmail_auto_import_enabled: true },
    messageIds: ['m1', 'm2', 'm3'],
    importResult: { total: 3, processed: 2, errors: 1 },
  });

  const outcome = await runGmailAutoImport('u1', 'cron', deps, morning);
  assert.equal(outcome.status, 'succeeded');

  const run = [...runsStore.values()][0];
  assert.deepEqual(run.stats, {
    documents_found: 3,
    documents_imported: 2,
    documents_skipped: 0,
    errors: 1,
  });
  assert.deepEqual(watermarks, [{ history_id: 'h-new', internal_date: 12345 }]);
});

test('failed scan records a failed run and does NOT advance the watermark', async () => {
  const { deps, runsStore, watermarks } = makeDeps({
    prefs: { gmail_auto_import_enabled: true },
    failScan: true,
  });

  const outcome = await runGmailAutoImport('u1', 'cron', deps, morning);
  assert.equal(outcome.status, 'failed');
  assert.equal([...runsStore.values()][0].status, 'failed');
  assert.equal(watermarks.length, 0);
});

test('failed run can be retried (idempotency does not block failures)', async () => {
  const shared = makeDeps({ prefs: { gmail_auto_import_enabled: true }, failScan: true });
  await runGmailAutoImport('u1', 'cron', shared.deps, morning);

  // Same deps/run store, scan now succeeds.
  shared.deps.scan = async () => ({
    message_ids: [],
    new_history_id: 'h-2',
    new_internal_date: null,
  });
  const retry = await runGmailAutoImport('u1', 'cron', shared.deps, morning);
  assert.equal(retry.status, 'succeeded');
});

test('daily frequency skips the pm slot; weekly skips non-Mondays', async () => {
  const enabled = { gmail_auto_import_enabled: true } as const;

  const daily = makeDeps({ prefs: { ...enabled, gmail_scan_frequency: 'daily' } });
  const pm = new Date('2026-06-08T15:00:00Z');
  const dailyOutcome = await runGmailAutoImport('u1', 'cron', daily.deps, pm);
  assert.equal(dailyOutcome.status, 'skipped');

  const weekly = makeDeps({ prefs: { ...enabled, gmail_scan_frequency: 'weekly' } });
  const tuesday = new Date('2026-06-09T06:00:00Z');
  const weeklyOutcome = await runGmailAutoImport('u1', 'cron', weekly.deps, tuesday);
  assert.equal(weeklyOutcome.status, 'skipped');
});

test('slot and idempotency key helpers', () => {
  assert.equal(currentSlot(new Date('2026-06-08T06:00:00Z')), 'am');
  assert.equal(currentSlot(new Date('2026-06-08T15:00:00Z')), 'pm');
  assert.equal(
    idempotencyKeyFor('u1', new Date('2026-06-08T06:00:00Z'), 'am'),
    'gmail_import:u1:2026-06-08:am',
  );
});
