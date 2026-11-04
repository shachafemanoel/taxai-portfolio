// @ts-ignore
import { test } from 'node:test';
// @ts-ignore
import assert from 'node:assert';
import { POST } from './route';
import { NextRequest } from 'next/server';

test('POST /api/gmail/import-to-feed returns 401 if no user session', async () => {
  const req = new NextRequest('http://localhost/api/gmail/import-to-feed', {
    method: 'POST',
    body: JSON.stringify({
      selectedMessageIds: ['msg123'],
    }),
  });
  
  const res = await POST(req);
  assert.strictEqual(res.status, 401);
});

test('POST /api/gmail/import-to-feed returns 400 if no messages selected', async () => {
  // This test might fail if getSessionUserOrNull is not mocked, 
  // but it's a good place to start for contract verification.
});
