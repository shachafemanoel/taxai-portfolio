import test from 'node:test';
import assert from 'node:assert/strict';
import { successResponse } from './mobile-response';

test('mobile success response serializes payload keys as snake_case', async () => {
  const response = successResponse({
    syncedAt: '2026-05-20T00:00:00.000Z',
    nextCursor: null,
    hasMore: false,
    nestedRows: [{ scanJobId: 'scan-1', totalAmount: 118 }],
  });

  const body = await response.json();

  assert.equal(body.success, true);
  assert.equal(body.data.synced_at, '2026-05-20T00:00:00.000Z');
  assert.equal(body.data.next_cursor, null);
  assert.equal(body.data.has_more, false);
  assert.equal(body.data.nested_rows[0].scan_job_id, 'scan-1');
  assert.equal(body.data.nestedRows, undefined);
});
