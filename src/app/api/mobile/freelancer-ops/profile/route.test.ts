import test from 'node:test';
import assert from 'node:assert/strict';
import { PUT } from './route';

test('mobile freelancer ops profile update requires Firebase bearer auth with mobile envelope', async () => {
  const response = await PUT(new Request('http://localhost/api/mobile/freelancer-ops/profile', {
    method: 'PUT',
    body: JSON.stringify({ business_type: 'osek_patur' }),
  }), { params: Promise.resolve({}) });
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
});
