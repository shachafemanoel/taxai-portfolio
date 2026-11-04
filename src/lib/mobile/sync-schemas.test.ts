import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mobileDeletedIdsSchema,
  mobileInvoiceSchema,
  mobileSyncPushSchema,
  paginatedPullSchema,
} from './sync-schemas';

test('mobile sync push schema defaults schema version and records', () => {
  const parsed = mobileSyncPushSchema.parse({});

  assert.equal(parsed.schemaVersion, 2);
  assert.deepEqual(parsed.records, []);
});

test('mobile sync push schema accepts snake_case client payloads', () => {
  const parsed = mobileSyncPushSchema.parse({
    schema_version: 2,
    profile: {
      business_name: 'Auto Invoice',
      owner_name: 'Owner',
      tax_id: '123',
      updated_at: '2026-05-20T00:00:00.000Z',
    },
    records: [{
      local_id: 'local-1',
      remote_id: 'remote-1',
      kind: 'invoice',
      counterparty_name: 'Vendor',
      invoice_number: 'INV-1',
      vat_amount: 18,
      total_amount: 118,
      supplier_tax_id: '515151515',
      needs_review: true,
      review_reasons: ['missing_checksum'],
      validation_notes: 'Missing checksum',
      updated_at: '2026-05-20T00:00:00.000Z',
      is_deleted: false,
    }],
  });

  assert.equal(parsed.schemaVersion, 2);
  assert.equal(parsed.profile?.businessName, 'Auto Invoice');
  assert.equal(parsed.records[0].localId, 'local-1');
  assert.equal(parsed.records[0].counterpartyName, 'Vendor');
  assert.equal(parsed.records[0].vatAmount, 18);
  assert.equal(parsed.records[0].supplierTaxId, '515151515');
  assert.equal(parsed.records[0].needsReview, true);
  assert.deepEqual(parsed.records[0].reviewReasons, ['missing_checksum']);
  assert.equal(parsed.records[0].validationNotes, 'Missing checksum');
  assert.equal(parsed.records[0].isDeleted, false);
});

test('mobile sync pull schemas accept stable DTO payloads', () => {
  const page = paginatedPullSchema(mobileInvoiceSchema).parse({
    entity: 'invoices',
    data: [
      {
        id: 'invoice-1',
        senderName: 'Vendor',
        amount: 100,
        vat: 18,
        totalAmount: 118,
        date: '2026-05-15T08:00:00.000Z',
        currency: 'ILS',
        isDeleted: false,
      },
    ],
    nextCursor: null,
    hasMore: false,
    totalCount: 1,
    pulledAt: '2026-05-15T09:00:00.000Z',
  });

  assert.equal(page.data[0].id, 'invoice-1');
  assert.equal(page.pulledAt, '2026-05-15T09:00:00.000Z');
});

test('mobile sync deleted tombstone schema requires server watermark', () => {
  const parsed = mobileDeletedIdsSchema.parse({
    invoices: ['invoice-1'],
    expenses: ['expense-1'],
    pulledAt: '2026-05-15T09:00:00.000Z',
  });

  assert.deepEqual(parsed.invoices, ['invoice-1']);
});

test('mobile sync deleted tombstone schema accepts enriched tombstones', () => {
  const parsed = mobileDeletedIdsSchema.parse({
    invoices: ['invoice-1'],
    expenses: [],
    tombstones: {
      invoices: [{ id: 'invoice-1', sourceExternalId: 'vega:abc', mobileExternalId: 'abc', fileChecksum: 'sha256:xyz' }],
      expenses: [],
    },
    pulledAt: '2026-05-15T09:00:00.000Z',
  });

  assert.deepEqual(parsed.invoices, ['invoice-1']);
  assert.equal(parsed.tombstones?.invoices[0].id, 'invoice-1');
  assert.equal(parsed.tombstones?.invoices[0].sourceExternalId, 'vega:abc');
  assert.equal(parsed.tombstones?.invoices[0].fileChecksum, 'sha256:xyz');
});

test('mobile sync deleted tombstone schema tombstones field is optional', () => {
  const parsed = mobileDeletedIdsSchema.parse({
    invoices: [],
    expenses: [],
    pulledAt: '2026-05-15T09:00:00.000Z',
  });

  assert.equal(parsed.tombstones, undefined);
});

test('mobile sync record schema rejects missing localId', () => {
  const { mobileSyncRecordSchema } = require('./sync-schemas');
  assert.throws(() => mobileSyncRecordSchema.parse({ kind: 'invoice' }));
});
