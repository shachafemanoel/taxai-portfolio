import test from 'node:test';
import assert from 'node:assert/strict';
import { GET } from './route';

test('v1 sync pull requires Firebase bearer auth with mobile envelope', async () => {
  const response = await GET(new Request('http://localhost/api/v1/sync/pull?entity=invoices'), {
    params: Promise.resolve({}),
  });
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});
