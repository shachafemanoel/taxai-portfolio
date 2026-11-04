/**
 * Unit tests for parseNullableNumber — covers all Israeli / European
 * number formats that appear in real scanned invoices.
 *
 * Run with:
 *   node --import tsx/esm --test src/lib/invoice-processing/parse-amount.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNullableNumber } from '@/lib/invoice-processing/utils';

// ── Standard decimal point ────────────────────────────────────────────────────
test('standard decimal: "123.45" → 123.45', () => {
  assert.equal(parseNullableNumber('123.45'), 123.45);
});

test('standard decimal: "0.50" → 0.5', () => {
  assert.equal(parseNullableNumber('0.50'), 0.5);
});

test('standard decimal with no fraction: "1000.00" → 1000', () => {
  assert.equal(parseNullableNumber('1000.00'), 1000);
});

// ── Comma as decimal separator (Israeli / European) ───────────────────────────
test('comma-decimal: "123,45" → 123.45', () => {
  assert.equal(parseNullableNumber('123,45'), 123.45);
});

test('comma-decimal: "1,50" → 1.5', () => {
  assert.equal(parseNullableNumber('1,50'), 1.5);
});

test('comma-decimal: "10,00" → 10', () => {
  assert.equal(parseNullableNumber('10,00'), 10);
});

test('comma-decimal: "2684,86" → 2684.86', () => {
  assert.equal(parseNullableNumber('2684,86'), 2684.86);
});

// ── Anglo thousands + decimal point ──────────────────────────────────────────
test('thousands+decimal: "1,234.56" → 1234.56', () => {
  assert.equal(parseNullableNumber('1,234.56'), 1234.56);
});

test('thousands+decimal: "12,345.00" → 12345', () => {
  assert.equal(parseNullableNumber('12,345.00'), 12345);
});

test('thousands+decimal: "2,612.83" → 2612.83', () => {
  assert.equal(parseNullableNumber('2,612.83'), 2612.83);
});

test('thousands+decimal: "2,684.86" → 2684.86', () => {
  assert.equal(parseNullableNumber('2,684.86'), 2684.86);
});

// ── European thousands dot + decimal comma ────────────────────────────────────
test('European: "1.234,56" → 1234.56', () => {
  assert.equal(parseNullableNumber('1.234,56'), 1234.56);
});

test('European: "12.345,00" → 12345', () => {
  assert.equal(parseNullableNumber('12.345,00'), 12345);
});

test('European: "1.000,50" → 1000.5', () => {
  assert.equal(parseNullableNumber('1.000,50'), 1000.5);
});

// ── Thousands only (no decimal part) ─────────────────────────────────────────
test('thousands-only comma: "1,234" → 1234', () => {
  assert.equal(parseNullableNumber('1,234'), 1234);
});

test('thousands-only comma: "12,345" → 12345', () => {
  assert.equal(parseNullableNumber('12,345'), 12345);
});

test('thousands-only dot: "1.234" → 1234', () => {
  assert.equal(parseNullableNumber('1.234'), 1234);
});

// ── Currency prefix variants ──────────────────────────────────────────────────
test('currency: "₪123.45" → 123.45', () => {
  assert.equal(parseNullableNumber('₪123.45'), 123.45);
});

test('currency: "₪1,234.56" → 1234.56', () => {
  assert.equal(parseNullableNumber('₪1,234.56'), 1234.56);
});

test('currency: "₪ 3,168.14" → 3168.14', () => {
  assert.equal(parseNullableNumber('₪ 3,168.14'), 3168.14);
});

test('currency: "₪2,684.86" → 2684.86', () => {
  assert.equal(parseNullableNumber('₪2,684.86'), 2684.86);
});

test('currency: "₪123,45" → 123.45 (comma-decimal with shekel)', () => {
  assert.equal(parseNullableNumber('₪123,45'), 123.45);
});

// ── Plain integers ────────────────────────────────────────────────────────────
test('integer: "1000" → 1000', () => {
  assert.equal(parseNullableNumber('1000'), 1000);
});

test('integer: 500 (already number) → 500', () => {
  assert.equal(parseNullableNumber(500), 500);
});

test('integer: 123.456 (already number, not thousands) → 123.46', () => {
  assert.equal(parseNullableNumber(123.456), 123.46);
});

// ── Null / empty inputs ───────────────────────────────────────────────────────
test('null → null', () => {
  assert.equal(parseNullableNumber(null), null);
});

test('undefined → null', () => {
  assert.equal(parseNullableNumber(undefined), null);
});

test('empty string → null', () => {
  assert.equal(parseNullableNumber(''), null);
});

test('non-numeric string → null', () => {
  assert.equal(parseNullableNumber('N/A'), null);
});

test('Infinity → null', () => {
  assert.equal(parseNullableNumber(Infinity), null);
});

// ── Real-world invoice samples ────────────────────────────────────────────────
test('Wolt: "3,168.14" → 3168.14', () => {
  assert.equal(parseNullableNumber('3,168.14'), 3168.14);
});

test('Wolt: "2,684.86" → 2684.86', () => {
  assert.equal(parseNullableNumber('2,684.86'), 2684.86);
});

test('Wolt: "483.28" → 483.28', () => {
  assert.equal(parseNullableNumber('483.28'), 483.28);
});

test('Dalkan: "366.15" → 366.15', () => {
  assert.equal(parseNullableNumber('366.15'), 366.15);
});

test('Dalkan: "310.30" → 310.3', () => {
  assert.equal(parseNullableNumber('310.30'), 310.3);
});

test('Dalkan: "55.85" → 55.85', () => {
  assert.equal(parseNullableNumber('55.85'), 55.85);
});

// ── Critical regression: must NOT turn decimals into large integers ───────────
test('regression: "123,45" must NOT become 12345', () => {
  const result = parseNullableNumber('123,45');
  assert.notEqual(result, 12345);
  assert.equal(result, 123.45);
});

test('regression: "1.234,56" must NOT become 1.234', () => {
  const result = parseNullableNumber('1.234,56');
  assert.notEqual(result, 1.234);
  assert.equal(result, 1234.56);
});

test('regression: "2,612.83" must NOT lose decimal → 2612.83', () => {
  assert.equal(parseNullableNumber('2,612.83'), 2612.83);
});
