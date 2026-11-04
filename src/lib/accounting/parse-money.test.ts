import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, parseMoneyDetailed } from '@/lib/accounting/parse-money';

test('parseMoney handles common Israeli and international money formats', () => {
  assert.equal(parseMoney('1234.56'), 1234.56);
  assert.equal(parseMoney('1,234.56'), 1234.56);
  assert.equal(parseMoney('1.234,56'), 1234.56);
  assert.equal(parseMoney('₪1,234.56'), 1234.56);
  assert.equal(parseMoney('1,234 ₪'), 1234);
  assert.equal(parseMoney(''), null);
  assert.equal(parseMoney(null), null);
});

test('parseMoney rejects ambiguous separators', () => {
  const result = parseMoneyDetailed('12,34,567');
  assert.equal(result.value, null);
  assert.match(result.reviewReason || '', /Ambiguous/);
});

test('parseMoney rejects identity-like values without money context', () => {
  const result = parseMoneyDetailed('123456782');
  assert.equal(result.value, null);
  assert.match(result.reviewReason || '', /identity-like/);
  assert.equal(parseMoney('₪123456782'), 123456782);
});
