import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeCursor,
  encodeCursor,
  filterSortAndPageRecords,
  MobileSyncInputError,
  parseSince,
} from './sync-pagination';

test('mobile sync cursor round-trips updatedAt and id', () => {
  const cursor = encodeCursor('2026-05-15T08:00:00.000Z', 'invoice-1', '2026-05-15T10:00:00.000Z');

  assert.deepEqual(decodeCursor(cursor), {
    updatedAt: '2026-05-15T08:00:00.000Z',
    id: 'invoice-1',
    pullStartedAt: '2026-05-15T10:00:00.000Z',
  });
});

test('mobile sync accepts legacy Firestore-native cursor shape', () => {
  const cursor = Buffer.from(JSON.stringify({
    updatedAt: '2026-05-15T08:00:00.000Z',
    id: 'invoice-1',
  })).toString('base64url');

  assert.deepEqual(decodeCursor(cursor), {
    updatedAt: '2026-05-15T08:00:00.000Z',
    id: 'invoice-1',
    pullStartedAt: undefined,
  });
});

test('mobile sync rejects invalid cursor boundaries with INVALID_CURSOR', () => {
  const cursor = Buffer.from(JSON.stringify({
    u: '2026-05-15T08:00:00.000Z',
    i: 'invoice-1',
    p: 'not-a-date',
  })).toString('base64url');

  assert.throws(
    () => decodeCursor(cursor),
    (err) => err instanceof MobileSyncInputError && err.code === 'INVALID_CURSOR',
  );
});

test('mobile sync rejects unsigned client-controlled cursor boundaries', () => {
  const cursor = Buffer.from(JSON.stringify({
    u: '2026-05-15T08:00:00.000Z',
    i: 'invoice-1',
    p: '2099-01-01T00:00:00.000Z',
  })).toString('base64url');

  assert.throws(
    () => decodeCursor(cursor),
    (err) => err instanceof MobileSyncInputError && err.code === 'INVALID_CURSOR',
  );
});

test('mobile sync rejects invalid cursors with INVALID_CURSOR', () => {
  assert.throws(
    () => decodeCursor('not-a-cursor'),
    (err) => err instanceof MobileSyncInputError && err.code === 'INVALID_CURSOR',
  );
});

test('mobile sync rejects invalid since timestamps with INVALID_REQUEST', () => {
  assert.throws(
    () => parseSince('nope'),
    (err) => err instanceof MobileSyncInputError && err.code === 'INVALID_REQUEST',
  );
});

test('mobile sync pagination returns an empty page when cursor is past the end', () => {
  const rows = [
    { id: 'a', updatedAt: '2026-05-15T08:00:00.000Z' },
    { id: 'b', updatedAt: '2026-05-15T09:00:00.000Z' },
  ];
  const result = filterSortAndPageRecords(rows, {
    sinceDate: null,
    cursorData: { updatedAt: '2026-05-15T10:00:00.000Z', id: 'z' },
    limit: 50,
    boundaryDate: new Date('2026-05-15T11:00:00.000Z'),
    boundary: '2026-05-15T11:00:00.000Z',
  });

  assert.deepEqual(result.page, []);
  assert.equal(result.hasMore, false);
  assert.equal(result.nextCursor, null);
  assert.equal(result.totalCount, 2);
});

test('mobile sync pagination sorts stably and emits next cursor', () => {
  const rows = [
    { id: 'c', updatedAt: '2026-05-15T09:00:00.000Z' },
    { id: 'a', updatedAt: '2026-05-15T08:00:00.000Z' },
    { id: 'b', updatedAt: '2026-05-15T08:00:00.000Z' },
  ];
  const result = filterSortAndPageRecords(rows, {
    sinceDate: null,
    cursorData: null,
    limit: 2,
    boundaryDate: new Date('2026-05-15T10:00:00.000Z'),
    boundary: '2026-05-15T10:00:00.000Z',
  });

  assert.deepEqual(result.page.map((row) => row.id), ['a', 'b']);
  assert.equal(result.hasMore, true);
  assert.deepEqual(decodeCursor(result.nextCursor), {
    updatedAt: '2026-05-15T08:00:00.000Z',
    id: 'b',
    pullStartedAt: '2026-05-15T10:00:00.000Z',
  });
});

test('mobile sync pagination excludes records after the fixed pull boundary', () => {
  const rows = [
    { id: 'a', updatedAt: '2026-05-15T08:00:00.000Z' },
    { id: 'b', updatedAt: '2026-05-15T09:00:00.000Z' },
    { id: 'later', updatedAt: '2026-05-15T10:00:00.001Z' },
  ];
  const result = filterSortAndPageRecords(rows, {
    sinceDate: new Date('2026-05-15T07:00:00.000Z'),
    cursorData: null,
    limit: 50,
    boundaryDate: new Date('2026-05-15T10:00:00.000Z'),
    boundary: '2026-05-15T10:00:00.000Z',
  });

  assert.deepEqual(result.page.map((row) => row.id), ['a', 'b']);
  assert.equal(result.hasMore, false);
  assert.equal(result.nextCursor, null);
  assert.equal(result.totalCount, 2);
});

test('mobile sync pagination uses strict previous watermark and includes boundary row', () => {
  const rows = [
    { id: 'previous', updatedAt: '2026-05-15T08:00:00.000Z' },
    { id: 'inside', updatedAt: '2026-05-15T09:00:00.000Z' },
    { id: 'boundary', updatedAt: '2026-05-15T10:00:00.000Z' },
  ];
  const result = filterSortAndPageRecords(rows, {
    sinceDate: new Date('2026-05-15T08:00:00.000Z'),
    cursorData: null,
    limit: 50,
    boundaryDate: new Date('2026-05-15T10:00:00.000Z'),
    boundary: '2026-05-15T10:00:00.000Z',
  });

  assert.deepEqual(result.page.map((row) => row.id), ['inside', 'boundary']);
});
