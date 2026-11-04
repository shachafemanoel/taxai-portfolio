import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runVatAutoDraft,
  vatDraftIdempotencyKey,
  type VatAutoDraftDeps,
  type VatAutoDraftSession,
} from '@/lib/automation/vat-auto-draft';
import {
  DEFAULT_AUTOMATION_PREFERENCES,
  EMPTY_RUN_STATS,
  type AutomationPreferences,
  type AutomationRun,
} from '@/lib/automation/types';

const session: VatAutoDraftSession = {
  id: 'ts1',
  businessId: 'b1',
  periodStart: new Date('2026-01-01T00:00:00.000Z'),
  periodEnd: new Date('2026-03-01T00:00:00.000Z'),
};

function makeDeps(overrides: {
  prefs?: Partial<AutomationPreferences>;
  validationErrors?: string[];
  failGenerate?: boolean;
} = {}) {
  const runsStore = new Map<string, AutomationRun>();
  const notifications: unknown[] = [];
  const readyMarks: Array<{ sessionId: string; snapshotId: string }> = [];
  let runCounter = 0;

  const deps: VatAutoDraftDeps = {
    getPreferences: async () => ({ ...DEFAULT_AUTOMATION_PREFERENCES, ...overrides.prefs }),
    generateReport: async () => {
      if (overrides.failGenerate) throw new Error('report exploded');
      return {
        report: {} as any,
        validation: {
          valid: !overrides.validationErrors?.length,
          errors: overrides.validationErrors ?? [],
        },
        snapshotId: 'snapshot-draft',
      };
    },
    markReady: async (_context, taxSessionId, snapshotId) => {
      readyMarks.push({ sessionId: taxSessionId, snapshotId });
      return {} as any;
    },
    notify: async (_userId, data) => void notifications.push(data),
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

  return { deps, runsStore, notifications, readyMarks };
}

test('disabled auto_draft_vat_report records a skipped run', async () => {
  const { deps, runsStore, notifications, readyMarks } = makeDeps({
    prefs: { auto_draft_vat_report: false },
  });
  const outcome = await runVatAutoDraft('u1', session, 'cron', deps);

  assert.equal(outcome.status, 'skipped');
  assert.equal([...runsStore.values()][0].status, 'skipped');
  assert.equal(notifications.length, 0);
  assert.equal(readyMarks.length, 0);
});

test('same period duplicate invocation is deduped via idempotency key', async () => {
  const shared = makeDeps();
  const first = await runVatAutoDraft('u1', session, 'cron', shared.deps);
  assert.equal(first.status, 'succeeded');

  const second = await runVatAutoDraft('u1', session, 'cron', shared.deps);
  assert.equal(second.status, 'already_ran');
  assert.equal([...shared.runsStore.values()].filter((r) => r.status === 'succeeded').length, 1);
});

test('successful draft marks session ready, logs run, and notifies', async () => {
  const { deps, runsStore, notifications, readyMarks } = makeDeps();
  const outcome = await runVatAutoDraft('u1', session, 'cron', deps);

  assert.equal(outcome.status, 'succeeded');
  assert.equal(outcome.period, '2026-01-02');
  assert.equal(outcome.snapshot_id, 'snapshot-draft');
  assert.deepEqual(readyMarks, [{ sessionId: 'ts1', snapshotId: 'snapshot-draft' }]);
  assert.equal(notifications.length, 1);
  assert.deepEqual([...runsStore.values()][0].stats, {
    ...EMPTY_RUN_STATS,
    documents_imported: 1,
  });
});

test('validation errors skip the run without marking draft_ready', async () => {
  const { deps, runsStore, notifications, readyMarks } = makeDeps({
    validationErrors: ['missing invoice number'],
  });
  const outcome = await runVatAutoDraft('u1', session, 'cron', deps);

  assert.equal(outcome.status, 'skipped');
  assert.equal([...runsStore.values()][0].status, 'skipped');
  assert.equal([...runsStore.values()][0].error_message, 'missing invoice number');
  assert.equal(notifications.length, 0);
  assert.equal(readyMarks.length, 0);
});

test('failed report generation records a failed run and can be retried', async () => {
  const shared = makeDeps({ failGenerate: true });
  const failed = await runVatAutoDraft('u1', session, 'cron', shared.deps);
  assert.equal(failed.status, 'failed');

  shared.deps.generateReport = async () => ({
    report: {} as any,
    validation: { valid: true, errors: [] },
    snapshotId: 'snapshot-retry',
  });
  const retry = await runVatAutoDraft('u1', session, 'cron', shared.deps);
  assert.equal(retry.status, 'succeeded');
});

test('vatDraftIdempotencyKey uses user and VAT period', () => {
  assert.equal(vatDraftIdempotencyKey('u1', '2026-01-02'), 'vat_draft:u1:2026-01-02');
});
