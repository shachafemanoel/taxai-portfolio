import test from 'node:test';
import assert from 'node:assert/strict';
import { GET } from './route';

test('data maintenance audit requires Firebase bearer auth', async () => {
  const response = await GET(new Request('http://localhost/api/mobile/data-maintenance/audit'), { params: Promise.resolve({}) });
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});
