import type { SenderConfig, scanGmailMessages as scanFnType, importInvoicesFromGmail as importFnType } from '@/lib/gmail/import';
import type { EmailTriageResult } from '@/lib/gmail/triage-agent';
import { importInvoicesFromGmail, scanGmailMessages } from '@/lib/gmail/import';

export interface GmailScanSummary {
  scanned: number;
  processed: number;
  review: number;
  failed: number;
}

interface GmailImportDeps {
  scan: typeof scanFnType;
  importer: typeof importFnType;
}

export class GmailImportService {
  constructor(private readonly deps: GmailImportDeps = { scan: scanGmailMessages, importer: importInvoicesFromGmail }) {}

  async scanAndImport(params: {
    userId: string;
    accessToken: string;
    startDate: Date;
    endDate: Date;
    senders?: SenderConfig[];
    selectedMessageIds?: string[];
  }): Promise<GmailScanSummary> {
    const { messages } = await this.deps.scan(
      params.accessToken,
      params.userId,
      params.startDate,
      params.endDate,
      params.senders,
    );

    const selectedIds = params.selectedMessageIds?.length
      ? new Set(params.selectedMessageIds)
      : null;
    const scannedMessages = selectedIds
      ? messages.filter((message) => selectedIds.has(message.messageId))
      : messages;
    const messageIdsForImport = scannedMessages.map((message) => message.messageId);

    const importResult = await this.deps.importer(
      params.accessToken,
      params.userId,
      params.startDate,
      params.endDate,
      params.senders,
      messageIdsForImport,
      new Map(scannedMessages
        .map((message) => [message.messageId, message.triageResult] as const)
        .filter((item): item is readonly [string, EmailTriageResult] => Boolean(item[1]) && typeof item[1] === 'object'),
      ),
    );

    const review = Math.max(0, importResult.total - importResult.processed - importResult.errors);

    return {
      scanned: scannedMessages.length,
      processed: importResult.processed,
      review,
      failed: importResult.errors,
    };
  }
}
