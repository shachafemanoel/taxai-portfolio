import test from 'node:test';
import assert from 'node:assert/strict';
import { GET } from './route';

test('mobile freelancer ops accountant package requires Firebase bearer auth with mobile envelope', async () => {
  const response = await GET(new Request('http://localhost/api/mobile/freelancer-ops/accountant-package?period=2026-05'), { params: Promise.resolve({}) });
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});
