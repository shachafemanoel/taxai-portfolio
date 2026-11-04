import test from 'node:test';
import assert from 'node:assert/strict';
import { GmailImportService } from '@/lib/services/gmail-import-service';
import type { SenderConfig } from '@/lib/gmail/import';

test('GmailImportService returns summary counters', async () => {
  const service = new GmailImportService({
    scan: async () => ({
      messages: [{ messageId: 'm1' }, { messageId: 'm2' }, { messageId: 'm3' }] as any,
      alreadyImported: [],
    }),
    importer: async () => ({ total: 3, processed: 2, errors: 1 }),
  } as any);

  const summary = await service.scanAndImport({
    userId: 'u1',
    accessToken: 'token',
    startDate: new Date('2026-04-01'),
    endDate: new Date('2026-04-21'),
  });

  assert.deepEqual(summary, {
    scanned: 3,
    processed: 2,
    review: 0,
    failed: 1,
  });
});

test('GmailImportService forwards only scanned selectedMessageIds to importer', async () => {
  let importedMessageIds: string[] = [];
  const service = new GmailImportService({
    scan: async () => ({
      messages: [{ messageId: 'm1' }, { messageId: 'm2' }, { messageId: 'm3' }] as any,
      alreadyImported: [],
    }),
    importer: async (
      _token: string | undefined,
      _userId: string,
      _start: Date,
      _end: Date,
      _senders: SenderConfig[] | undefined,
      selected: string[] | undefined,
    ) => {
      importedMessageIds = selected || [];
      return { total: importedMessageIds.length, processed: 1, errors: 0 };
    },
  } as any);

  const summary = await service.scanAndImport({
    userId: 'u1',
    accessToken: 'token',
    startDate: new Date('2026-04-01'),
    endDate: new Date('2026-04-21'),
    selectedMessageIds: ['m2', 'm999'],
  });

  assert.deepEqual(importedMessageIds, ['m2']);
  assert.equal(summary.scanned, 1);
});
