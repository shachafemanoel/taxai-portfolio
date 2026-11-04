import test from 'node:test';
import assert from 'node:assert/strict';
import { GmailScanService } from '@/lib/services/gmail-scan-service';
import { ServiceError } from '@/lib/services/error-service';

test('GmailScanService imports only selected non-duplicate message IDs', async () => {
  let selectedForwarded: string[] | undefined;
  const service = new GmailScanService(
    {
      scanAndImport: async (params: { selectedMessageIds?: string[] }) => {
        selectedForwarded = params.selectedMessageIds;
        return { scanned: 1, processed: 1, review: 0, failed: 0 };
      },
    } as never,
    {
      hasImportedGmailMessage: async (_userId: string, messageId: string) => messageId === 'dup-message',
    } as never,
  );

  const result = await service.scanAndImport({
    userId: 'user_1',
    accessToken: 'token',
    startDate: new Date('2026-04-01'),
    endDate: new Date('2026-04-21'),
    selectedMessageIds: ['keep-message', 'dup-message'],
  });

  assert.deepEqual(selectedForwarded, ['keep-message']);
  assert.equal(result.status, 'partial');
  assert.equal(result.warnings.length, 1);
  assert.deepEqual(result.summary, { scanned: 1, processed: 1, review: 0, failed: 0 });
});

test('GmailScanService skips import when all selected message IDs are already imported', async () => {
  let importCalled = false;
  const service = new GmailScanService(
    {
      scanAndImport: async () => {
        importCalled = true;
        return { scanned: 0, processed: 0, review: 0, failed: 0 };
      },
    } as never,
    {
      hasImportedGmailMessage: async () => true,
    } as never,
  );

  const result = await service.scanAndImport({
    userId: 'user_1',
    accessToken: 'token',
    startDate: new Date('2026-04-01'),
    endDate: new Date('2026-04-21'),
    selectedMessageIds: ['dup-1'],
  });

  assert.equal(importCalled, false);
  assert.deepEqual(result.summary, { scanned: 0, processed: 0, review: 0, failed: 0 });
  assert.equal(result.status, 'partial');
});

test('GmailScanService timeout throws retryable ServiceError with 504', async () => {
  const service = new GmailScanService({} as never, {} as never);

  await assert.rejects(
    (service as unknown as { withTimeout: <T>(promise: Promise<T>, timeoutMs: number) => Promise<T> }).withTimeout(
      new Promise(() => {}),
      5,
    ),
    (error: unknown) => {
      assert.ok(error instanceof ServiceError);
      assert.equal(error.code, 'TIMEOUT');
      assert.equal(error.status, 504);
      assert.equal(error.retryable, true);
      return true;
    },
  );
});

// ── scanIncrementally (B3) ────────────────────────────────────────────────────

import {
  scanIncrementally,
  type IncrementalGmailClient,
} from '@/lib/services/gmail-scan-service';
import { DEFAULT_AUTOMATION_PREFERENCES } from '@/lib/automation/types';

function stubClient(overrides: Partial<IncrementalGmailClient>): IncrementalGmailClient {
  return {
    listHistory: async () => ({ messageIds: [], newHistoryId: null }),
    listMessagesAfter: async () => [],
    getMessageMeta: async () => ({ internalDate: null, fromEmail: null }),
    getCurrentHistoryId: async () => null,
    ...overrides,
  };
}

test('scanIncrementally uses history.list when a historyId watermark exists', async () => {
  const client = stubClient({
    listHistory: async (startHistoryId) => {
      assert.equal(startHistoryId, 'h-100');
      return { messageIds: ['m1', 'm2'], newHistoryId: 'h-200' };
    },
    getMessageMeta: async (id) => ({
      internalDate: id === 'm2' ? 2000 : 1000,
      fromEmail: 'a@x.com',
    }),
  });

  const result = await scanIncrementally(
    'u1',
    { ...DEFAULT_AUTOMATION_PREFERENCES, gmail_last_history_id: 'h-100' },
    client,
  );

  assert.deepEqual(result.message_ids, ['m1', 'm2']);
  assert.equal(result.new_history_id, 'h-200');
  assert.equal(result.new_internal_date, 2000);
});

test('scanIncrementally falls back to messages.list when historyId is expired (404)', async () => {
  let fellBack = false;
  const client = stubClient({
    listHistory: async () => {
      throw Object.assign(new Error('historyId expired'), { status: 404 });
    },
    listMessagesAfter: async (unixSeconds) => {
      fellBack = true;
      assert.ok(unixSeconds > 0);
      return ['m9'];
    },
    getMessageMeta: async () => ({ internalDate: 9000, fromEmail: 'b@y.com' }),
    getCurrentHistoryId: async () => 'h-fresh',
  });

  const result = await scanIncrementally(
    'u1',
    {
      ...DEFAULT_AUTOMATION_PREFERENCES,
      gmail_last_history_id: 'h-old',
      gmail_last_scanned_internal_date: 1_700_000_000_000,
    },
    client,
  );

  assert.equal(fellBack, true);
  assert.deepEqual(result.message_ids, ['m9']);
  assert.equal(result.new_history_id, 'h-fresh');
  assert.equal(result.new_internal_date, 9000);
});

test('scanIncrementally filters by sender allowlist on the history path', async () => {
  const client = stubClient({
    listHistory: async () => ({ messageIds: ['keep', 'drop'], newHistoryId: 'h-2' }),
    getMessageMeta: async (id) => ({
      internalDate: 100,
      fromEmail: id === 'keep' ? 'allowed@x.com' : 'other@y.com',
    }),
  });

  const result = await scanIncrementally(
    'u1',
    {
      ...DEFAULT_AUTOMATION_PREFERENCES,
      gmail_last_history_id: 'h-1',
      gmail_sender_allowlist: ['Allowed@x.com'],
    },
    client,
  );

  assert.deepEqual(result.message_ids, ['keep']);
});

test('scanIncrementally with no watermark uses the 60-day fallback window', async () => {
  let usedSeconds = 0;
  const client = stubClient({
    listMessagesAfter: async (unixSeconds) => {
      usedSeconds = unixSeconds;
      return [];
    },
    getCurrentHistoryId: async () => 'h-init',
  });

  const before = Math.floor((Date.now() - 61 * 24 * 60 * 60 * 1000) / 1000);
  const result = await scanIncrementally('u1', { ...DEFAULT_AUTOMATION_PREFERENCES }, client);
  assert.ok(usedSeconds > before, 'fallback window should be ~60 days back');
  assert.equal(result.new_history_id, 'h-init');
  assert.deepEqual(result.message_ids, []);
});

test('scanIncrementally rethrows non-404 history errors', async () => {
  const client = stubClient({
    listHistory: async () => {
      throw Object.assign(new Error('quota'), { status: 429 });
    },
  });

  await assert.rejects(
    scanIncrementally(
      'u1',
      { ...DEFAULT_AUTOMATION_PREFERENCES, gmail_last_history_id: 'h-1' },
      client,
    ),
    /quota/,
  );
});
