import test from 'node:test';
import assert from 'node:assert/strict';
import { POST } from './route';

test('mobile sync push requires Firebase bearer auth with mobile envelope', async () => {
  const response = await POST(new Request('http://localhost/api/mobile/sync/push', {
    method: 'POST',
    body: JSON.stringify({ records: [] }),
  }), { params: Promise.resolve({}) });
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});
