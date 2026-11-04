/**
 * AutomationRun records at users/{uid}/automationRuns/{runId}.
 *
 * startRun() is the idempotency gate: it refuses to create a second run with
 * the same idempotency_key while one is `running` or already `succeeded`
 * (failed/skipped runs may be retried).
 *
 * The Firestore handle is injectable so unit tests can pass a fake collection.
 */

import { users } from '@/lib/firebase/shared';
import {
  AutomationRun,
  AutomationRunStats,
  AutomationRunStatus,
  AutomationRunTrigger,
  AutomationRunType,
  EMPTY_RUN_STATS,
} from './types';

/** Minimal slice of the Firestore collection API used by this repository. */
export interface RunCollectionLike {
  doc(id?: string): {
    id: string;
    set(data: Record<string, unknown>): Promise<unknown>;
    update(data: Record<string, unknown>): Promise<unknown>;
    get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
  };
  where(field: string, op: '==', value: unknown): {
    limit(n: number): {
      get(): Promise<{ docs: Array<{ id: string; data(): Record<string, unknown> }> }>;
    };
  };
  orderBy(field: string, dir: 'desc'): RunQueryLike;
}

export interface RunQueryLike {
  where(field: string, op: '==', value: unknown): RunQueryLike;
  startAfter(value: unknown): RunQueryLike;
  limit(n: number): RunQueryLike;
  get(): Promise<{ docs: Array<{ id: string; data(): Record<string, unknown> }> }>;
}

function defaultCollection(userId: string): RunCollectionLike {
  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');
  return u.collection('automationRuns') as unknown as RunCollectionLike;
}

function toRun(id: string, data: Record<string, unknown>): AutomationRun {
  return {
    id,
    type: data.type as AutomationRunType,
    status: data.status as AutomationRunStatus,
    trigger: (data.trigger as AutomationRunTrigger) ?? 'cron',
    idempotency_key: String(data.idempotency_key ?? ''),
    started_at: String(data.started_at ?? ''),
    finished_at: (data.finished_at as string | null) ?? null,
    stats: (data.stats as AutomationRunStats) ?? { ...EMPTY_RUN_STATS },
    error_message: (data.error_message as string | null) ?? null,
  };
}

/**
 * Creates a `running` AutomationRun, or returns null when a run with the same
 * idempotency_key is already running or succeeded.
 */
export async function startRun(
  userId: string,
  type: AutomationRunType,
  trigger: AutomationRunTrigger,
  idempotencyKey: string,
  collection: RunCollectionLike = defaultCollection(userId),
): Promise<AutomationRun | null> {
  const existing = await collection
    .where('idempotency_key', '==', idempotencyKey)
    .limit(10)
    .get();
  const blocking = existing.docs.find((d) => {
    const status = d.data().status;
    return status === 'running' || status === 'succeeded';
  });
  if (blocking) return null;

  const doc = collection.doc();
  const run: AutomationRun = {
    id: doc.id,
    type,
    status: 'running',
    trigger,
    idempotency_key: idempotencyKey,
    started_at: new Date().toISOString(),
    finished_at: null,
    stats: { ...EMPTY_RUN_STATS },
    error_message: null,
  };
  const { id: _id, ...data } = run;
  await doc.set(data);
  return run;
}

export async function finishRun(
  userId: string,
  runId: string,
  status: Exclude<AutomationRunStatus, 'running'>,
  stats: AutomationRunStats,
  errorMessage?: string,
  collection: RunCollectionLike = defaultCollection(userId),
): Promise<void> {
  await collection.doc(runId).update({
    status,
    stats,
    finished_at: new Date().toISOString(),
    error_message: errorMessage ?? null,
  });
}

/** Convenience: record a run that did nothing (e.g. automation disabled). */
export async function recordSkippedRun(
  userId: string,
  type: AutomationRunType,
  trigger: AutomationRunTrigger,
  idempotencyKey: string,
  reason: string,
  collection: RunCollectionLike = defaultCollection(userId),
): Promise<AutomationRun | null> {
  const run = await startRun(userId, type, trigger, idempotencyKey, collection);
  if (!run) return null;
  await finishRun(userId, run.id, 'skipped', { ...EMPTY_RUN_STATS }, reason, collection);
  return { ...run, status: 'skipped', error_message: reason };
}

export async function listRuns(
  userId: string,
  opts: { limit: number; cursor?: string; type?: AutomationRunType },
  collection: RunCollectionLike = defaultCollection(userId),
): Promise<{ runs: AutomationRun[]; next_cursor: string | null }> {
  let query: RunQueryLike = collection.orderBy('started_at', 'desc');
  if (opts.type) query = query.where('type', '==', opts.type);
  if (opts.cursor) query = query.startAfter(opts.cursor);
  const limit = Math.max(1, Math.min(opts.limit, 100));
  const snap = await query.limit(limit + 1).get();

  const runs = snap.docs.slice(0, limit).map((d) => toRun(d.id, d.data()));
  const hasMore = snap.docs.length > limit;
  const nextCursor = hasMore && runs.length > 0 ? runs[runs.length - 1].started_at : null;
  return { runs, next_cursor: nextCursor };
}
