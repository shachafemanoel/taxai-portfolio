import test from 'node:test';
import assert from 'node:assert/strict';

import {
  approveSession,
  assertTaxSessionAccess,
  ensureOpenTaxSessionForContext,
  findOpenTaxSessionForContext,
  markDraftReady,
  reopenSession,
  setTaxSessionStoreForTests,
  updateTaxSessionStatusForContext,
} from '@/lib/session/tax-session-service';
import {
  InvalidSessionTransitionError,
  SessionAccessDeniedError,
  SessionNotFoundError,
  SessionStatusNotSupportedError,
} from '@/lib/session/session-errors';

function makeContext(userId: string, businessId: string, reportingPeriod?: string) {
  return {
    userId,
    business: { businessId, reportingPeriod },
  } as any;
}

function makeSession(overrides: Record<string, any> = {}) {
  return {
    id: 'ts1',
    userId: 'u1',
    businessId: 'b1',
    taxYear: 2026,
    periodType: 'bimonthly',
    periodStart: new Date('2026-01-01T00:00:00.000Z'),
    periodEnd: new Date('2026-03-01T00:00:00.000Z'),
    status: 'open',
    label: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    lockedAt: null,
    closedAt: null,
    draftSnapshotId: null,
    approvedSnapshotId: null,
    approvedAt: null,
    ...overrides,
  } as any;
}

test('findOpenTaxSessionForContext returns existing open session', async () => {
  const ctx = makeContext('u1', 'b1');
  const session = makeSession();

  const restore = setTaxSessionStoreForTests({
    findOpenFirestoreTaxSession: async () => session,
  });
  try {
    const result = await findOpenTaxSessionForContext(ctx);
    assert.equal(result?.id, 'ts1');
  } finally {
    restore();
  }
});

test('ensureOpenTaxSessionForContext creates a session when missing', async () => {
  const ctx = makeContext('u1', 'b1');

  const restore = setTaxSessionStoreForTests({
    findOpenFirestoreTaxSession: async () => null,
    createFirestoreTaxSession: async (data: any) => ({
      id: 'ts_created',
      ...data,
      status: 'open',
    }),
  });
  try {
    const result = await ensureOpenTaxSessionForContext(ctx, {}, new Date());
    assert.equal(result.id, 'ts_created');
    assert.equal(result.userId, 'u1');
    assert.equal(result.businessId, 'b1');
    assert.equal(result.periodType, 'bimonthly');
  } finally {
    restore();
  }
});

test('ensureOpenTaxSessionForContext respects monthly reporting period', async () => {
  const ctx = makeContext('u1', 'b1', 'monthly');

  const restore = setTaxSessionStoreForTests({
    findOpenFirestoreTaxSession: async () => null,
    createFirestoreTaxSession: async (data: any) => ({
      id: 'ts_created',
      ...data,
      status: 'open',
    }),
  });
  try {
    const result = await ensureOpenTaxSessionForContext(ctx, {}, new Date('2026-05-13T12:00:00Z'));
    assert.equal(result.periodType, 'monthly');
    assert.equal(new Date(result.periodStart).toISOString(), '2026-05-01T00:00:00.000Z');
    assert.equal(new Date(result.periodEnd).toISOString(), '2026-06-01T00:00:00.000Z');
  } finally {
    restore();
  }
});

test('ensureOpenTaxSessionForContext creates bimonthly bounds from settings', async () => {
  const ctx = makeContext('u1', 'b1', 'bimonthly');

  const restore = setTaxSessionStoreForTests({
    findOpenFirestoreTaxSession: async () => null,
    createFirestoreTaxSession: async (data: any) => ({
      id: 'ts_created',
      ...data,
      status: 'open',
    }),
  });
  try {
    const result = await ensureOpenTaxSessionForContext(ctx, {}, new Date('2026-04-13T12:00:00Z'));
    assert.equal(result.periodType, 'bimonthly');
    assert.equal(new Date(result.periodStart).toISOString(), '2026-03-01T00:00:00.000Z');
    assert.equal(new Date(result.periodEnd).toISOString(), '2026-05-01T00:00:00.000Z');
  } finally {
    restore();
  }
});

test('assertTaxSessionAccess throws not found', async () => {
  const ctx = makeContext('u1', 'b1');
  const restore = setTaxSessionStoreForTests({
    getFirestoreTaxSessionById: async () => null,
  });

  try {
    await assert.rejects(
      () => assertTaxSessionAccess({ context: ctx, taxSessionId: 'missing' }),
      (err: any) => err instanceof SessionNotFoundError,
    );
  } finally {
    restore();
  }
});

test('assertTaxSessionAccess throws access denied', async () => {
  const ctx = makeContext('u1', 'b1');
  const restore = setTaxSessionStoreForTests({
    getFirestoreTaxSessionById: async () => makeSession({ userId: 'u2', businessId: 'b2' }),
  });

  try {
    await assert.rejects(
      () => assertTaxSessionAccess({ context: ctx, taxSessionId: 'ts1' }),
      (err: any) => err instanceof SessionAccessDeniedError,
    );
  } finally {
    restore();
  }
});

test('assertTaxSessionAccess throws unsupported status', async () => {
  const ctx = makeContext('u1', 'b1');
  const restore = setTaxSessionStoreForTests({
    getFirestoreTaxSessionById: async () => makeSession({ status: 'closed' }),
  });

  try {
    await assert.rejects(
      () =>
        assertTaxSessionAccess({
          context: ctx,
          taxSessionId: 'ts1',
          supportedStatuses: ['open'],
        }),
      (err: any) => err instanceof SessionStatusNotSupportedError,
    );
  } finally {
    restore();
  }
});

test('markDraftReady transitions open session to draft_ready with snapshot id', async () => {
  const ctx = makeContext('u1', 'b1');
  let patch: Record<string, any> | null = null;
  const restore = setTaxSessionStoreForTests({
    getFirestoreTaxSessionById: async () => makeSession({ status: 'open' }),
    updateFirestoreTaxSession: async (_userId: string, taxSessionId: string, nextPatch: any) => {
      patch = nextPatch;
      return makeSession({ id: taxSessionId, ...nextPatch });
    },
  });

  try {
    const result = await markDraftReady(ctx, 'ts1', 'snapshot-draft');
    assert.equal(result?.status, 'draft_ready');
    assert.deepEqual(patch, { status: 'draft_ready', draftSnapshotId: 'snapshot-draft' });
  } finally {
    restore();
  }
});

test('approveSession transitions draft_ready session to locked with approved snapshot', async () => {
  const ctx = makeContext('u1', 'b1');
  let patch: Record<string, any> | null = null;
  let precondition: Record<string, any> | undefined;
  const restore = setTaxSessionStoreForTests({
    getFirestoreTaxSessionById: async () => makeSession({ status: 'draft_ready' }),
    updateFirestoreTaxSession: async (_userId: string, taxSessionId: string, nextPatch: any, options?: any) => {
      patch = nextPatch;
      precondition = options;
      return makeSession({ id: taxSessionId, ...nextPatch });
    },
  });

  try {
    const result = await approveSession(ctx, 'ts1', async () => 'snapshot-approved');
    assert.equal(result.snapshot_id, 'snapshot-approved');
    assert.match(result.approved_at, /^\d{4}-\d{2}-\d{2}T/);
    const approvedPatch = patch as unknown as Record<string, any>;
    assert.ok(approvedPatch);
    assert.equal(approvedPatch.status, 'locked');
    assert.equal(approvedPatch.approvedSnapshotId, 'snapshot-approved');
    assert.ok(approvedPatch.approvedAt instanceof Date);
    assert.ok(approvedPatch.lockedAt instanceof Date);
    // The write must carry the concurrency precondition on the pre-write status.
    assert.deepEqual(precondition, { expectedStatus: 'draft_ready' });
  } finally {
    restore();
  }
});

test('reopenSession transitions locked session back to open', async () => {
  const ctx = makeContext('u1', 'b1');
  let patch: Record<string, any> | null = null;
  const restore = setTaxSessionStoreForTests({
    getFirestoreTaxSessionById: async () => makeSession({ status: 'locked' }),
    updateFirestoreTaxSession: async (_userId: string, taxSessionId: string, nextPatch: any) => {
      patch = nextPatch;
      return makeSession({ id: taxSessionId, ...nextPatch });
    },
  });

  try {
    const result = await reopenSession(ctx, 'ts1');
    assert.equal(result?.status, 'open');
    assert.deepEqual(patch, {
      status: 'open',
      lockedAt: null,
      approvedAt: null,
      approvedSnapshotId: null,
    });
  } finally {
    restore();
  }
});

test('updateTaxSessionStatusForContext allows a legal transition (open → closed)', async () => {
  const ctx = makeContext('u1', 'b1');
  let patch: Record<string, any> | null = null;
  const restore = setTaxSessionStoreForTests({
    getFirestoreTaxSessionById: async () => makeSession({ status: 'open' }),
    updateFirestoreTaxSession: async (_userId: string, taxSessionId: string, nextPatch: any) => {
      patch = nextPatch;
      return makeSession({ id: taxSessionId, ...nextPatch });
    },
  });

  try {
    const result = await updateTaxSessionStatusForContext(ctx, 'ts1', 'closed');
    assert.equal(result?.status, 'closed');
    const closedPatch = patch as unknown as Record<string, any>;
    assert.ok(closedPatch);
    assert.ok(closedPatch.closedAt instanceof Date);
  } finally {
    restore();
  }
});

test('updateTaxSessionStatusForContext rejects illegal transitions (locked → archived)', async () => {
  const ctx = makeContext('u1', 'b1');
  let wrote = false;
  const restore = setTaxSessionStoreForTests({
    getFirestoreTaxSessionById: async () => makeSession({ status: 'locked' }),
    updateFirestoreTaxSession: async (_userId: string, taxSessionId: string, nextPatch: any) => {
      wrote = true;
      return makeSession({ id: taxSessionId, ...nextPatch });
    },
  });

  try {
    await assert.rejects(
      () => updateTaxSessionStatusForContext(ctx, 'ts1', 'archived'),
      (err: any) => err instanceof InvalidSessionTransitionError,
    );
    assert.equal(wrote, false);
  } finally {
    restore();
  }
});

test('approval flow rejects illegal transitions with invalid_transition', async () => {
  const ctx = makeContext('u1', 'b1');
  const restore = setTaxSessionStoreForTests({
    getFirestoreTaxSessionById: async () => makeSession({ status: 'open' }),
  });

  try {
    await assert.rejects(
      () => approveSession(ctx, 'ts1', async () => 'snapshot-approved'),
      (err: any) => err instanceof InvalidSessionTransitionError && err.code === 'invalid_transition',
    );
  } finally {
    restore();
  }
});
