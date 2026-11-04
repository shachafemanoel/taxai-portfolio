import type { SenderConfig } from '@/lib/gmail/import';
import { GmailImportService, type GmailScanSummary } from '@/lib/services/gmail-import-service';
import { ServiceError } from '@/lib/services/error-service';
import { IdempotencyService } from '@/lib/services/idempotency-service';
import { getGmailClientForUser } from '@/lib/gmail/client';
import type { AutomationPreferences } from '@/lib/automation/types';

// ── Incremental scan (Gmail watermark) ────────────────────────────────────────

/** Minimal slice of the Gmail API used by scanIncrementally — injectable for tests. */
export interface IncrementalGmailClient {
  listHistory(startHistoryId: string): Promise<{
    messageIds: string[];
    newHistoryId: string | null;
  }>;
  listMessagesAfter(unixSeconds: number, fromAllowlist: string[]): Promise<string[]>;
  getMessageMeta(id: string): Promise<{ internalDate: number | null; fromEmail: string | null }>;
  getCurrentHistoryId(): Promise<string | null>;
}

export interface IncrementalScanResult {
  message_ids: string[];
  new_history_id: string | null;
  new_internal_date: number | null;
}

const FALLBACK_LOOKBACK_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

async function defaultIncrementalClient(userId: string): Promise<IncrementalGmailClient> {
  const gmail = await getGmailClientForUser(userId);
  return {
    async listHistory(startHistoryId) {
      const messageIds: string[] = [];
      let pageToken: string | undefined;
      let newHistoryId: string | null = null;
      do {
        const res = await gmail.users.history.list({
          userId: 'me',
          startHistoryId,
          historyTypes: ['messageAdded'],
          pageToken,
        });
        newHistoryId = res.data.historyId ?? newHistoryId;
        for (const entry of res.data.history ?? []) {
          for (const added of entry.messagesAdded ?? []) {
            if (added.message?.id) messageIds.push(added.message.id);
          }
        }
        pageToken = res.data.nextPageToken ?? undefined;
      } while (pageToken);
      return { messageIds: [...new Set(messageIds)], newHistoryId };
    },
    async listMessagesAfter(unixSeconds, fromAllowlist) {
      const fromClause = fromAllowlist.length
        ? ` from:(${fromAllowlist.join(' OR ')})`
        : '';
      const res = await gmail.users.messages.list({
        userId: 'me',
        q: `after:${unixSeconds}${fromClause}`,
        maxResults: 100,
      });
      return (res.data.messages ?? [])
        .map((m: { id?: string | null }) => m.id)
        .filter((id: string | null | undefined): id is string => Boolean(id));
    },
    async getMessageMeta(id) {
      const res = await gmail.users.messages.get({
        userId: 'me',
        id,
        format: 'metadata',
        metadataHeaders: ['From'],
      });
      const fromHeader = (res.data.payload?.headers ?? []).find(
        (h: { name?: string | null }) => h.name?.toLowerCase() === 'from',
      );
      const fromRaw = String(fromHeader?.value ?? '');
      const match = fromRaw.match(/<([^>]+)>/);
      const fromEmail = (match ? match[1] : fromRaw).trim().toLowerCase() || null;
      const internalDate = res.data.internalDate ? Number(res.data.internalDate) : null;
      return { internalDate, fromEmail };
    },
    async getCurrentHistoryId() {
      const res = await gmail.users.getProfile({ userId: 'me' });
      return res.data.historyId ? String(res.data.historyId) : null;
    },
  };
}

/**
 * Lists candidate Gmail message IDs added since the user's watermark.
 *
 * Uses history.list with the stored historyId; when the watermark is missing
 * or expired (Gmail 404s old historyIds) it falls back to messages.list with
 * an `after:` query from the internalDate watermark (60 days back when null) —
 * i.e. worst case equals today's full-window scan.
 *
 * The caller persists the returned watermark values only after a successful import.
 */
export async function scanIncrementally(
  userId: string,
  prefs: AutomationPreferences,
  client?: IncrementalGmailClient,
): Promise<IncrementalScanResult> {
  const gmail = client ?? (await defaultIncrementalClient(userId));
  const allowlist = prefs.gmail_sender_allowlist.map((e) => e.trim().toLowerCase()).filter(Boolean);

  if (prefs.gmail_last_history_id) {
    try {
      const { messageIds, newHistoryId } = await gmail.listHistory(prefs.gmail_last_history_id);
      const { ids, newestInternalDate } = await filterByAllowlist(gmail, messageIds, allowlist);
      return {
        message_ids: ids,
        new_history_id: newHistoryId ?? prefs.gmail_last_history_id,
        new_internal_date: newestInternalDate ?? prefs.gmail_last_scanned_internal_date,
      };
    } catch (error) {
      const status = (error as { status?: number; code?: number }).status
        ?? (error as { code?: number }).code;
      if (status !== 404) throw error;
      // Expired historyId — fall through to the messages.list fallback.
    }
  }

  const sinceMs = prefs.gmail_last_scanned_internal_date ?? Date.now() - FALLBACK_LOOKBACK_MS;
  const messageIds = await gmail.listMessagesAfter(Math.floor(sinceMs / 1000), allowlist);
  const { ids, newestInternalDate } = await filterByAllowlist(gmail, messageIds, []);
  return {
    message_ids: ids,
    new_history_id: await gmail.getCurrentHistoryId(),
    new_internal_date: newestInternalDate ?? prefs.gmail_last_scanned_internal_date,
  };
}

async function filterByAllowlist(
  gmail: IncrementalGmailClient,
  messageIds: string[],
  allowlist: string[],
): Promise<{ ids: string[]; newestInternalDate: number | null }> {
  if (messageIds.length === 0) return { ids: [], newestInternalDate: null };

  const ids: string[] = [];
  let newestInternalDate: number | null = null;
  for (const id of messageIds) {
    const meta = await gmail.getMessageMeta(id);
    if (meta.internalDate && (!newestInternalDate || meta.internalDate > newestInternalDate)) {
      newestInternalDate = meta.internalDate;
    }
    if (allowlist.length === 0 || (meta.fromEmail && allowlist.includes(meta.fromEmail))) {
      ids.push(id);
    }
  }
  return { ids, newestInternalDate };
}

export interface GmailScanResult {
  summary: GmailScanSummary;
  warnings: string[];
  status: 'ok' | 'partial';
}

export class GmailScanService {
  constructor(
    private readonly gmailImportService = new GmailImportService(),
    private readonly idempotency = new IdempotencyService(),
  ) {}

  async scanAndImport(params: {
    userId: string;
    accessToken: string;
    startDate: Date;
    endDate: Date;
    senders?: SenderConfig[];
    selectedMessageIds?: string[];
  }): Promise<GmailScanResult> {
    const dedupedMessageIds = await this.filterImportedMessages(params.userId, params.selectedMessageIds);
    const warnings: string[] = [];

    if (params.selectedMessageIds?.length && dedupedMessageIds.length !== params.selectedMessageIds.length) {
      warnings.push('Some Gmail messages were skipped because they were already imported.');
    }
    if (params.selectedMessageIds?.length && dedupedMessageIds.length === 0) {
      return {
        summary: { scanned: 0, processed: 0, review: 0, failed: 0 },
        warnings,
        status: 'partial',
      };
    }

    const summary = await this.withTimeout(
      this.gmailImportService.scanAndImport({
        userId: params.userId,
        accessToken: params.accessToken,
        startDate: params.startDate,
        endDate: params.endDate,
        senders: params.senders,
        selectedMessageIds: params.selectedMessageIds ? dedupedMessageIds : undefined,
      }),
      90_000,
    );

    const status: 'ok' | 'partial' = summary.failed > 0 || warnings.length > 0 ? 'partial' : 'ok';
    return { summary, warnings, status };
  }

  private async filterImportedMessages(userId: string, messageIds?: string[]) {
    if (!messageIds?.length) return [];

    const keep: string[] = [];
    for (const messageId of messageIds) {
      const exists = await this.idempotency.hasImportedGmailMessage(userId, messageId);
      if (!exists) keep.push(messageId);
    }
    return keep;
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => setTimeout(() => reject(new ServiceError({
        code: 'TIMEOUT',
        status: 504,
        retryable: true,
        message: 'Gmail scan timed out. Please try again.',
      })), timeoutMs)),
    ]);
  }
}
