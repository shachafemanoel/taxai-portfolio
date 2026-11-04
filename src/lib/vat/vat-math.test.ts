import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  VAT_TRIPLE_LENIENT_ABS_TOLERANCE,
  VAT_TRIPLE_STRICT_ABS_TOLERANCE,
  isVatTripleConsistent,
  vatTripleTolerance,
} from './vat-math';

test('vatTripleTolerance uses the absolute floor for small totals', () => {
  assert.equal(vatTripleTolerance(1), VAT_TRIPLE_STRICT_ABS_TOLERANCE);
  assert.equal(vatTripleTolerance(1, VAT_TRIPLE_LENIENT_ABS_TOLERANCE), VAT_TRIPLE_LENIENT_ABS_TOLERANCE);
});

test('vatTripleTolerance scales at 1.5% for large totals', () => {
  assert.equal(vatTripleTolerance(10_000), 150);
  assert.equal(vatTripleTolerance(10_000, VAT_TRIPLE_LENIENT_ABS_TOLERANCE), 150);
});

test('consistent triple passes the strict profile', () => {
  // 100 + 18 = 118 exactly
  assert.equal(isVatTripleConsistent(100, 18, 118), true);
  // drift of exactly the floor is still allowed (<=)
  assert.equal(isVatTripleConsistent(100, 18, 118.1), true);
});

test('drift beyond the strict floor fails, but passes the lenient profile', () => {
  // sum = 11.8, total = 12.3 → drift 0.5; strict tolerance ≈ 0.18, lenient 1.5
  assert.equal(isVatTripleConsistent(10, 1.8, 12.3), false);
  assert.equal(isVatTripleConsistent(10, 1.8, 12.3, VAT_TRIPLE_LENIENT_ABS_TOLERANCE), true);
});

test('large totals tolerate proportional drift in both profiles', () => {
  // 1.5% of 100,000 = 1,500
  assert.equal(isVatTripleConsistent(84_745, 15_254, 100_000 + 1_400), true);
  assert.equal(isVatTripleConsistent(84_745, 15_254, 100_000 + 1_700), false);
});
