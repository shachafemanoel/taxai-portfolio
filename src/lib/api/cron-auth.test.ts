import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAuthorizedCronRequest } from './cron-auth';

function req(headers: Record<string, string>): Pick<Request, 'headers'> {
  return { headers: new Headers(headers) };
}

const SECRET = 's3cret-value';

test('correct Bearer secret is authorized', () => {
  assert.equal(isAuthorizedCronRequest(req({ authorization: `Bearer ${SECRET}` }), SECRET), true);
});

test('missing secret fails closed even with matching-looking header', () => {
  assert.equal(isAuthorizedCronRequest(req({ authorization: 'Bearer undefined' }), undefined), false);
  assert.equal(isAuthorizedCronRequest(req({ authorization: 'Bearer ' }), ''), false);
});

test('x-vercel-cron header is NOT accepted as authentication', () => {
  assert.equal(isAuthorizedCronRequest(req({ 'x-vercel-cron': '1' }), SECRET), false);
  assert.equal(
    isAuthorizedCronRequest(req({ 'x-vercel-cron': '1', authorization: 'Bearer wrong' }), SECRET),
    false,
  );
});

test('wrong, malformed, or missing Authorization header is rejected', () => {
  assert.equal(isAuthorizedCronRequest(req({ authorization: 'Bearer nope' }), SECRET), false);
  assert.equal(isAuthorizedCronRequest(req({ authorization: SECRET }), SECRET), false);
  assert.equal(isAuthorizedCronRequest(req({}), SECRET), false);
});

test('length mismatch does not throw (timing-safe compare guard)', () => {
  assert.equal(isAuthorizedCronRequest(req({ authorization: 'Bearer x' }), SECRET), false);
  assert.equal(isAuthorizedCronRequest(req({ authorization: `Bearer ${SECRET}extra` }), SECRET), false);
});
