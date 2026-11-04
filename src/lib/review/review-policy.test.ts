import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateReviewPolicy } from '@/lib/review/review-policy';

test('evaluateReviewPolicy: no entity -> review required (high)', () => {
  const result = evaluateReviewPolicy({ taxSessionId: 'ts1', entityType: 'invoice', entityId: 'i1' });
  assert.equal(result.reviewRequired, true);
  assert.ok(result.reasons.includes('missing_entity_context'));
  assert.equal(result.severity, 'high');
});

test('evaluateReviewPolicy: flagged invoice -> review required (high)', () => {
  const result = evaluateReviewPolicy({
    taxSessionId: 'ts1',
    entityType: 'invoice',
    entityId: 'i1',
    entity: { aiStatus: 'FLAGGED', invoiceNumber: '123', totalAmount: 100, date: new Date().toISOString() },
  });

  assert.equal(result.reviewRequired, true);
  assert.ok(result.reasons.includes('flagged_status'));
  assert.equal(result.severity, 'high');
});

test('evaluateReviewPolicy: valid invoice -> no review', () => {
  const result = evaluateReviewPolicy({
    taxSessionId: 'ts1',
    entityType: 'invoice',
    entityId: 'i1',
    entity: { aiStatus: 'PROCESSED', invoiceNumber: '123', totalAmount: 100, date: new Date().toISOString() },
  });

  assert.equal(result.reviewRequired, false);
  assert.deepEqual(result.reasons, []);
  assert.equal(result.severity, 'low');
});

