import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideSyncPushAction } from './sync';

const T0 = '2026-07-01T10:00:00.000Z';
const T1 = '2026-07-01T11:00:00.000Z';

function invoice(overrides: Partial<{ kind: 'invoice' | 'expense'; isDeleted: boolean; updatedAt: string | null }> = {}) {
  return { kind: 'invoice' as const, isDeleted: false, updatedAt: T1, ...overrides };
}

function existing(overrides: Partial<{ kind: 'invoice' | 'expense'; record: Record<string, unknown> | null }> = {}) {
  return { kind: 'invoice' as const, record: { isDeleted: false, updatedAt: T0 }, ...overrides };
}

test('new live record is created (regression: was skipped_checksum_conflict)', () => {
  assert.deepEqual(decideSyncPushAction(invoice(), null), { action: 'create' });
});

test('new record with no server twin and a local delete acks as skipped_not_found', () => {
  assert.deepEqual(decideSyncPushAction(invoice({ isDeleted: true }), null), {
    action: 'skip',
    status: 'skipped_not_found',
  });
});

test('kind mismatch on a resolved identity is a checksum conflict', () => {
  assert.deepEqual(decideSyncPushAction(invoice(), existing({ kind: 'expense' })), {
    action: 'skip',
    status: 'skipped_checksum_conflict',
  });
});

test('server tombstone wins over a live incoming update', () => {
  assert.deepEqual(
    decideSyncPushAction(invoice(), existing({ record: { isDeleted: true, updatedAt: T0 } })),
    { action: 'skip', status: 'skipped_deleted_on_server' },
  );
});

test('server-newer revision wins over an older incoming update', () => {
  assert.deepEqual(
    decideSyncPushAction(invoice({ updatedAt: T0 }), existing({ record: { isDeleted: false, updatedAt: T1 } })),
    { action: 'skip', status: 'skipped_older_than_server' },
  );
});

test('incoming delete of a live server record soft-deletes it', () => {
  assert.deepEqual(decideSyncPushAction(invoice({ isDeleted: true }), existing()), {
    action: 'soft_delete',
  });
});

test('incoming delete of an already-deleted server record is acked without a write', () => {
  assert.deepEqual(
    decideSyncPushAction(invoice({ isDeleted: true }), existing({ record: { isDeleted: true, updatedAt: T0 } })),
    { action: 'ack_delete' },
  );
});

test('newer incoming revision updates the existing record', () => {
  assert.deepEqual(decideSyncPushAction(invoice(), existing()), { action: 'update' });
});

test('missing timestamps never count as older — update proceeds', () => {
  assert.deepEqual(
    decideSyncPushAction(invoice({ updatedAt: null }), existing({ record: { isDeleted: false, updatedAt: T1 } })),
    { action: 'update' },
  );
  assert.deepEqual(
    decideSyncPushAction(invoice(), existing({ record: { isDeleted: false } })),
    { action: 'update' },
  );
});

test('delete of an older local revision still defers to the newer server revision', () => {
  // Server edited the record after the device queued the delete → server wins.
  assert.deepEqual(
    decideSyncPushAction(invoice({ isDeleted: true, updatedAt: T0 }), existing({ record: { isDeleted: false, updatedAt: T1 } })),
    { action: 'skip', status: 'skipped_older_than_server' },
  );
});
