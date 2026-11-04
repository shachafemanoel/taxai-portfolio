import assert from 'node:assert/strict';
import test from 'node:test';
import { bankMatchActionSchema, bankStatementImportSchema } from './bank-statements';

test('bank import accepts minor units and snake_case fields', () => {
  const parsed = bankStatementImportSchema.safeParse({
    source_file: {
      file_name: 'account.csv',
      mime_type: 'text/csv',
      checksum: 'a'.repeat(64),
    },
    rows: [{
      source_row_hash: 'b'.repeat(64),
      booking_date: '2026-07-01T00:00:00.000Z',
      description: 'Fuel',
      amount_minor: -12345,
      currency: 'ILS',
    }],
  });
  assert.equal(parsed.success, true);
});

test('bank import rejects floating point minor units', () => {
  const parsed = bankStatementImportSchema.safeParse({
    source_file: { file_name: 'x.csv', mime_type: 'text/csv', checksum: 'a'.repeat(64) },
    rows: [{
      source_row_hash: 'b'.repeat(64),
      booking_date: '2026-07-01T00:00:00.000Z',
      description: 'Fuel',
      amount_minor: 12.5,
      currency: 'ILS',
    }],
  });
  assert.equal(parsed.success, false);
});

test('match action always requires explicit user approval', () => {
  const parsed = bankMatchActionSchema.safeParse({
    action: 'match',
    document_id: 'doc-1',
    document_kind: 'expense',
  });
  assert.equal(parsed.success, false);
});

test('match action requires document identity', () => {
  const parsed = bankMatchActionSchema.safeParse({ action: 'match', approved_by_user: true });
  assert.equal(parsed.success, false);
});
