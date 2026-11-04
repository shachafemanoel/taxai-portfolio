import test from 'node:test';
import assert from 'node:assert/strict';
import { redactSensitiveText, sanitizeForLogging, summarizeProviderFailure } from '@/lib/invoice-processing/redaction';

test('redactSensitiveText removes bearer tokens, API keys, and signed URL query params', () => {
  const input =
    'Authorization: Bearer ide_1234567890abcdef1234567890abcdef ' +
    'https://example.com/file?X-Amz-Signature=abc123&token=xyz789 apiKey=AIzaSyExampleTokenValue000';

  const output = redactSensitiveText(input);

  assert.doesNotMatch(output, /ide_1234567890abcdef1234567890abcdef/);
  assert.doesNotMatch(output, /abc123/);
  assert.doesNotMatch(output, /xyz789/);
  assert.doesNotMatch(output, /AIzaSyExampleTokenValue000/);
  assert.match(output, /\[REDACTED\]/);
});

test('sanitizeForLogging redacts secret-shaped object keys recursively', () => {
  const payload = sanitizeForLogging({
    apiKey: 'ide_secret',
    nested: {
      authorization: 'Bearer secret',
      safe: 'visible',
    },
  });

  assert.deepEqual(payload, {
    apiKey: '[REDACTED]',
    nested: {
      authorization: '[REDACTED]',
      safe: 'visible',
    },
  });
});

test('summarizeProviderFailure returns safe provider summaries for auth errors', () => {
  assert.equal(
    summarizeProviderFailure('UNAUTHENTICATED', 'Missing or invalid bearer token.'),
    'Invoice extraction API authentication failed',
  );
});
