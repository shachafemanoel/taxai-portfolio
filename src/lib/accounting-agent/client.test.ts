import assert from 'node:assert/strict';
import test from 'node:test';
import { accountingProposalInputSchema } from './client';

test('accounting proposal accepts only deterministic tax period formats', () => {
  const parsed = accountingProposalInputSchema.safeParse({
    request_id: 'request-1',
    tax_readiness: {
      period: '2026-07/2026-08',
      ready: false,
      blocking_reasons: ['missing_original'],
    },
  });
  assert.equal(parsed.success, true);
});

test('accounting proposal rejects invalid confidence', () => {
  const parsed = accountingProposalInputSchema.safeParse({
    request_id: 'request-1',
    evidence: [{ field_name: 'total', value: '1', source_label: 'page-1', confidence: 1.5 }],
  });
  assert.equal(parsed.success, false);
});
