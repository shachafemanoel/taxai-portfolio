import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startRun,
  finishRun,
  listRuns,
  recordSkippedRun,
  type RunCollectionLike,
  type RunQueryLike,
} from '@/lib/automation/run-repository';
import { EMPTY_RUN_STATS } from '@/lib/automation/types';

/** In-memory fake of the Firestore collection slice used by the repository. */
function fakeCollection(): RunCollectionLike & { store: Map<string, Record<string, unknown>> } {
  const store = new Map<string, Record<string, unknown>>();
  let counter = 0;

  function makeQuery(filters: Array<[string, unknown]>, after: unknown, limit: number): RunQueryLike {
    return {
      where: (field, _op, value) => makeQuery([...filters, [field, value]], after, limit),
      startAfter: (value) => makeQuery(filters, value, limit),
      limit: (n) => makeQuery(filters, after, n),
      get: async () => {
        let entries = [...store.entries()].sort((a, b) =>
          String(b[1].started_at).localeCompare(String(a[1].started_at)),
        );
        for (const [field, value] of filters) {
          entries = entries.filter(([, data]) => data[field] === value);
        }
        if (after != null) {
          entries = entries.filter(([, data]) => String(data.started_at) < String(after));
        }
        return {
          docs: entries.slice(0, limit).map(([id, data]) => ({ id, data: () => data })),
        };
      },
    };
  }

  return {
    store,
    doc(id?: string) {
      const docId = id ?? `run_${++counter}`;
      return {
        id: docId,
        set: async (data: Record<string, unknown>) => void store.set(docId, { ...data }),
        update: async (data: Record<string, unknown>) =>
          void store.set(docId, { ...(store.get(docId) ?? {}), ...data }),
        get: async () => ({
          exists: store.has(docId),
          data: () => store.get(docId),
        }),
      };
    },
    where(field: string, _op: '==', value: unknown) {
      return {
        limit: (n: number) => ({
          get: async () => {
            const docs = [...store.entries()]
              .filter(([, data]) => data[field] === value)
              .slice(0, n)
              .map(([id, data]) => ({ id, data: () => data }));
            return { docs };
          },
        }),
      };
    },
    orderBy: () => makeQuery([], null, 100),
  };
}

test('startRun creates a running run with the idempotency key', async () => {
  const col = fakeCollection();
  const run = await startRun('u1', 'gmail_import', 'cron', 'gmail_import:u1:2026-06-12:am', col);

  assert.ok(run);
  assert.equal(run!.status, 'running');
  assert.equal(run!.idempotency_key, 'gmail_import:u1:2026-06-12:am');
  assert.equal(col.store.size, 1);
});

test('startRun returns null for a duplicate idempotency key (running or succeeded)', async () => {
  const col = fakeCollection();
  const first = await startRun('u1', 'gmail_import', 'cron', 'key-1', col);
  assert.ok(first);

  const duplicateWhileRunning = await startRun('u1', 'gmail_import', 'cron', 'key-1', col);
  assert.equal(duplicateWhileRunning, null);

  await finishRun('u1', first!.id, 'succeeded', { ...EMPTY_RUN_STATS, documents_imported: 2 }, undefined, col);
  const duplicateAfterSuccess = await startRun('u1', 'gmail_import', 'cron', 'key-1', col);
  assert.equal(duplicateAfterSuccess, null);
});

test('startRun allows retry after a failed run with the same key', async () => {
  const col = fakeCollection();
  const first = await startRun('u1', 'vat_draft', 'cron', 'vat_draft:u1:2026-01/2026-02', col);
  await finishRun('u1', first!.id, 'failed', { ...EMPTY_RUN_STATS, errors: 1 }, 'boom', col);

  const retry = await startRun('u1', 'vat_draft', 'cron', 'vat_draft:u1:2026-01/2026-02', col);
  assert.ok(retry);
  assert.notEqual(retry!.id, first!.id);
});

test('recordSkippedRun stores a skipped run with the reason', async () => {
  const col = fakeCollection();
  const run = await recordSkippedRun('u1', 'gmail_import', 'cron', 'key-skip', 'disabled', col);
  assert.ok(run);
  assert.equal(run!.status, 'skipped');
  assert.equal(col.store.get(run!.id)?.status, 'skipped');
  assert.equal(col.store.get(run!.id)?.error_message, 'disabled');
});

test('listRuns paginates by started_at cursor without duplicates', async () => {
  const col = fakeCollection();
  for (let i = 0; i < 5; i++) {
    const run = await startRun('u1', 'gmail_import', 'cron', `key-${i}`, col);
    // Make started_at strictly increasing for deterministic ordering.
    col.store.get(run!.id)!.started_at = `2026-06-0${i + 1}T00:00:00.000Z`;
  }

  const page1 = await listRuns('u1', { limit: 2 }, col);
  assert.equal(page1.runs.length, 2);
  assert.ok(page1.next_cursor);

  const page2 = await listRuns('u1', { limit: 2, cursor: page1.next_cursor! }, col);
  assert.equal(page2.runs.length, 2);

  const ids = new Set([...page1.runs, ...page2.runs].map((r) => r.id));
  assert.equal(ids.size, 4);
});

test('listRuns filters by type', async () => {
  const col = fakeCollection();
  await startRun('u1', 'gmail_import', 'cron', 'g-1', col);
  await startRun('u1', 'vat_draft', 'cron', 'v-1', col);

  const { runs } = await listRuns('u1', { limit: 10, type: 'vat_draft' }, col);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].type, 'vat_draft');
});
