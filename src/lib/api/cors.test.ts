import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCorsAllowlist, resolveCorsOrigin } from './cors';

test('empty allowlist denies every origin (no CORS headers)', () => {
  assert.equal(resolveCorsOrigin('https://evil.example', []), null);
  assert.equal(resolveCorsOrigin(null, []), null);
});

test('allowlisted origin is reflected with credentials', () => {
  assert.deepEqual(resolveCorsOrigin('https://app.example', ['https://app.example']), {
    origin: 'https://app.example',
    credentials: true,
  });
});

test('non-listed origin is denied even when an allowlist exists', () => {
  assert.equal(resolveCorsOrigin('https://evil.example', ['https://app.example']), null);
});

test('wildcard entry allows any origin but NEVER with credentials', () => {
  assert.deepEqual(resolveCorsOrigin('https://anything.example', ['*']), {
    origin: '*',
    credentials: false,
  });
  assert.deepEqual(resolveCorsOrigin(null, ['*', 'https://app.example']), {
    origin: '*',
    credentials: false,
  });
});

test('requests without an Origin header get no CORS decision', () => {
  assert.equal(resolveCorsOrigin(null, ['https://app.example']), null);
});

test('parseCorsAllowlist trims entries and drops blanks', () => {
  assert.deepEqual(parseCorsAllowlist(' https://a.example , ,https://b.example '), [
    'https://a.example',
    'https://b.example',
  ]);
  assert.deepEqual(parseCorsAllowlist(undefined), []);
  assert.deepEqual(parseCorsAllowlist(''), []);
});
