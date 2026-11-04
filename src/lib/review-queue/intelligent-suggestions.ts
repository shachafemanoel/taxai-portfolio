import 'server-only';

import { fixMissingFieldsFlow, type FixMissingFieldsOutput } from '@/lib/ai/workflows/fix-missing-fields.flow';
import { preprocessDocumentForAnalysis } from '@/lib/ai/document-preprocess';
import { extractFromText } from '@/lib/ai/text-parser';
import { downloadDriveFileBuffer, getDriveClient, getDriveClientForUser, getDriveFileMetadata } from '@/lib/drive/client';
import { isScannableInvoiceAttachmentMime } from '@/lib/gmail/attachment-mimes';
import { extractGmailPlainText } from '@/lib/gmail/body-utils';
import { getGmailClient, getGmailClientForUser, getMessageDetails, getThreadDetails, listMessages } from '@/lib/gmail/client';
import { extractInvoiceMetadata, getAttachment } from '@/lib/gmail/parser';
import {
  computeGapFills,
  type CurrentRecordSnapshot,
  type GmailSuggestionPayload,
} from '@/lib/gmail/review-suggestions';
import { normalizeEmail } from '@/lib/gmail/search-scope';
import { extractStoredFileEvidence } from '@/lib/invoice-processing/stored-file-loader';
import type { ScanJobRecord } from '@/lib/invoice-processing/types';
import type { ReviewValidationFinding } from '@/lib/review-queue/types';

type ReviewKind = 'invoice' | 'expense';
type EvidenceSourceType =
  | 'record_content'
  | 'drive_file'
  | 'scan_job_file'
  | 'gmail_message'
  | 'gmail_thread'
  | 'gmail_related';

type QuickExtract = GmailSuggestionPayload & {
  date?: string | null;
  merchantName?: string | null;
  currency?: string | null;
};

type EvidenceSource = {
  sourceType: EvidenceSourceType;
  sourceId: string;
  label: string;
  text: string;
  quickExtract: QuickExtract;
  attachmentsScanned: number;
  attachmentFileNames: string[];
  gmailMessageId?: string;
  threadId?: string | null;
  senderEmail?: string | null;
  subject?: string | null;
};

type SearchClues = {
  invoiceNumber: string | null;
  taxId: string | null;
  senderEmail: string | null;
  merchantName: string | null;
  recordDate: string | null;
};

export type ReviewQueueSuggestionParams = {
  userId: string;
  accessToken?: string;
  kind: ReviewKind;
  current: CurrentRecordSnapshot;
  contentRaw?: string | null;
  gmailMessageId?: string | null;
  driveFileId?: string | null;
  senderEmail?: string | null;
  title?: string | null;
  recordDate?: string | null;
  gmailOnly?: boolean;
  linkedScanJob?: ScanJobRecord | null;
  validationFindings?: ReviewValidationFinding[];
};

export type ReviewQueueSuggestionResult = {
  suggested: FixMissingFieldsOutput;
  fillsGaps: Partial<GmailSuggestionPayload>;
  meta: {
    sourceCount: number;
    textChars: number;
    attachmentsScanned: number;
    attachmentFileNames: string[];
    gmailMessagesScanned: string[];
    gmailQueries: string[];
    sourceLabels: string[];
  };
};

const MAX_EVIDENCE_TEXT_CHARS = 12_000;
const MAX_BODY_TEXT_CHARS = 8_000;
const RELATED_GMAIL_MESSAGE_LIMIT = 3;

function clipText(value: string, max = MAX_EVIDENCE_TEXT_CHARS) {
  const normalized = value.replace(/\0/g, ' ').trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max)}\n...[truncated]`;
}

function asPositiveNumber(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function asStringOrNull(value: unknown): string | null {
  const s = typeof value === 'string' ? value.trim() : '';
  return s || null;
}

function deriveQuickExtract(text: string): QuickExtract {
  const extracted = extractFromText(text) as Partial<{
    invoiceNumber: string;
    amount: number;
    vat: number;
    totalAmount: number;
    senderTaxId: string;
    date: string;
    senderName: string;
    currency: string;
  }>;

  return {
    invoiceNumber: asStringOrNull(extracted.invoiceNumber),
    amount: asPositiveNumber(extracted.amount),
    vat: asPositiveNumber(extracted.vat),
    totalAmount: asPositiveNumber(extracted.totalAmount),
    taxId: asStringOrNull(extracted.senderTaxId),
    date: asStringOrNull(extracted.date),
    merchantName: asStringOrNull(extracted.senderName),
    currency: asStringOrNull(extracted.currency),
  };
}

function uniqueStrings(values: Array<string | null | undefined>) {
  return [...new Set(values.map((value) => (value || '').trim()).filter(Boolean))];
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function formatDateForGmail(date: Date) {
  return date.toISOString().slice(0, 10).replace(/-/g, '/');
}

function cleanQuotedTerm(value: string | null | undefined) {
  if (!value) return null;
  const cleaned = value.replace(/["']/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || null;
}

function buildDateWindow(recordDate: string | null | undefined) {
  if (!recordDate) return 'newer_than:24m';
  const parsed = new Date(recordDate);
  if (Number.isNaN(parsed.getTime())) return 'newer_than:24m';
  const after = formatDateForGmail(addDays(parsed, -45));
  const before = formatDateForGmail(addDays(parsed, 45));
  return `after:${after} before:${before}`;
}

function buildMerchantPhrase(value: string | null | undefined) {
  const cleaned = cleanQuotedTerm(value);
  if (!cleaned) return null;
  return cleaned.split(/\s+/).slice(0, 5).join(' ');
}

function firstNonEmpty(...values: Array<string | null | undefined>) {
  for (const value of values) {
    const normalized = asStringOrNull(value);
    if (normalized) return normalized;
  }
  return null;
}

function buildSearchClues(
  params: ReviewQueueSuggestionParams,
  evidence: EvidenceSource[],
): SearchClues {
  const invoiceNumber = firstNonEmpty(
    params.current.invoiceNumber,
    ...evidence.map((item) => item.quickExtract.invoiceNumber),
  );
  const taxId = firstNonEmpty(
    params.current.taxId,
    ...evidence.map((item) => item.quickExtract.taxId),
  );
  const senderEmail = firstNonEmpty(
    normalizeEmail(params.senderEmail),
    ...evidence.map((item) => normalizeEmail(item.senderEmail)),
  );
  const merchantName = firstNonEmpty(
    params.title,
    ...evidence.map((item) => item.quickExtract.merchantName),
  );
  const recordDate = firstNonEmpty(
    params.recordDate,
    ...evidence.map((item) => item.quickExtract.date),
  );

  return {
    invoiceNumber,
    taxId,
    senderEmail,
    merchantName,
    recordDate,
  };
}

function buildRelatedGmailQueries(clues: SearchClues) {
  const baseFilters = [
    buildDateWindow(clues.recordDate),
    'has:attachment',
    '-in:trash',
    '-in:spam',
    '(invoice OR receipt OR חשבונית OR קבלה OR אסמכתא OR "חשבונית מס")',
  ].join(' ');

  const queries: string[] = [];
  const senderEmail = clues.senderEmail;
  const invoiceNumber = cleanQuotedTerm(clues.invoiceNumber);
  const taxId = cleanQuotedTerm(clues.taxId);
  const merchantPhrase = buildMerchantPhrase(clues.merchantName);

  if (senderEmail && invoiceNumber) {
    queries.push(`${baseFilters} from:${senderEmail} "${invoiceNumber}"`);
  }
  if (senderEmail && taxId) {
    queries.push(`${baseFilters} from:${senderEmail} "${taxId}"`);
  }
  if (senderEmail) {
    queries.push(`${baseFilters} from:${senderEmail}`);
  }
  if (invoiceNumber) {
    queries.push(`${baseFilters} "${invoiceNumber}"`);
  }
  if (taxId) {
    queries.push(`${baseFilters} "${taxId}"`);
  }
  if (merchantPhrase) {
    queries.push(`${baseFilters} "${merchantPhrase}"`);
  }

  return uniqueStrings(queries).slice(0, 4);
}

async function collectContentRawEvidence(contentRaw: string | null | undefined): Promise<EvidenceSource | null> {
  const text = clipText(contentRaw || '');
  if (!text) return null;

  return {
    sourceType: 'record_content',
    sourceId: 'contentRaw',
    label: 'Stored OCR text',
    text,
    quickExtract: deriveQuickExtract(text),
    attachmentsScanned: 0,
    attachmentFileNames: [],
  };
}

async function collectDriveFileEvidence(
  userId: string,
  accessToken: string | undefined,
  driveFileId: string | null | undefined,
): Promise<EvidenceSource | null> {
  if (!driveFileId?.trim()) return null;

  try {
    const drive = accessToken 
      ? getDriveClient(accessToken)
      : await getDriveClientForUser(userId).catch(() => null);

    if (!drive) return null;

    const metadata = await getDriveFileMetadata(drive, driveFileId.trim());
    const mimeType = String(metadata.mimeType || '').trim();
    if (!isScannableInvoiceAttachmentMime(mimeType)) return null;

    const buffer = await downloadDriveFileBuffer(drive, driveFileId.trim());
    const prepared = await preprocessDocumentForAnalysis({
      buffer,
      mimeType,
      filename: String(metadata.name || 'document'),
    });
    const text = clipText(prepared.rawText || '');
    if (!text) return null;

    return {
      sourceType: 'drive_file',
      sourceId: driveFileId.trim(),
      label: `Google Drive file: ${String(metadata.name || 'document')}`,
      text,
      quickExtract: deriveQuickExtract(text),
      attachmentsScanned: 1,
      attachmentFileNames: [String(metadata.name || 'document')],
    };
  } catch {
    return null;
  }
}

async function collectLinkedScanJobEvidence(
  linkedScanJob: ScanJobRecord | null | undefined,
  accessToken: string | undefined,
): Promise<EvidenceSource | null> {
  if (!linkedScanJob) return null;

  const fileEvidence = await extractStoredFileEvidence({
    scanJob: linkedScanJob,
    accessToken,
  });
  if (!fileEvidence?.text) return null;

  return {
    sourceType: 'scan_job_file',
    sourceId: linkedScanJob.id,
    label: `Source scan file: ${fileEvidence.label}`,
    text: clipText(fileEvidence.text),
    quickExtract: deriveQuickExtract(fileEvidence.text),
    attachmentsScanned: 1,
    attachmentFileNames: [fileEvidence.label],
  };
}

async function collectGmailMessageEvidence(params: {
  gmail: ReturnType<typeof getGmailClient>;
  gmailMessageId: string;
  sourceType: EvidenceSourceType;
  label: string;
  maxAttachments: number;
}): Promise<EvidenceSource | null> {
  const details = await getMessageDetails(params.gmail, params.gmailMessageId, 'full');
  const metadata = extractInvoiceMetadata(details);
  const bodyText = clipText(extractGmailPlainText(details), MAX_BODY_TEXT_CHARS);
  const dateIso =
    metadata.date instanceof Date && !Number.isNaN(metadata.date.getTime())
      ? metadata.date.toISOString()
      : '';

  const attachmentFileNames: string[] = [];
  const attachmentSections: string[] = [];

  for (const attachment of metadata.attachments) {
    if (attachmentFileNames.length >= params.maxAttachments) break;
    if (!isScannableInvoiceAttachmentMime(attachment.mimeType)) continue;

    try {
      const buffer = await getAttachment(params.gmail, params.gmailMessageId, attachment.id);
      const prepared = await preprocessDocumentForAnalysis({
        buffer,
        mimeType: attachment.mimeType,
        filename: attachment.filename,
      });
      const text = clipText(prepared.rawText || '');
      if (!text) continue;

      attachmentFileNames.push(attachment.filename);
      attachmentSections.push(`--- Attachment: ${attachment.filename} ---\n${text}`);
    } catch {
      /* skip broken attachment */
    }
  }

  const headerSection = [
    metadata.subject ? `Subject: ${metadata.subject}` : '',
    metadata.senderEmail ? `From: ${metadata.senderEmail}` : '',
    dateIso ? `Date: ${dateIso}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const fullText = clipText(
    [
      headerSection,
      bodyText ? `--- Message Body ---\n${bodyText}` : '',
      ...attachmentSections,
    ]
      .filter(Boolean)
      .join('\n\n'),
  );

  if (!fullText) return null;

  return {
    sourceType: params.sourceType,
    sourceId: params.gmailMessageId,
    label: params.label,
    text: fullText,
    quickExtract: deriveQuickExtract(fullText),
    attachmentsScanned: attachmentFileNames.length,
    attachmentFileNames,
    gmailMessageId: params.gmailMessageId,
    threadId: typeof details.threadId === 'string' ? details.threadId : null,
    senderEmail: normalizeEmail(metadata.senderEmail) || metadata.senderEmail || null,
    subject: metadata.subject || null,
  };
}

async function collectThreadEvidence(
  userId: string,
  accessToken: string | undefined,
  linkedMessage: EvidenceSource | null,
  seenMessageIds: Set<string>,
): Promise<EvidenceSource[]> {
  if (!linkedMessage?.threadId) return [];

  try {
    const gmail = accessToken 
      ? getGmailClient(accessToken)
      : await getGmailClientForUser(userId).catch(() => null);

    if (!gmail) return [];

    const thread = await getThreadDetails(gmail, linkedMessage.threadId, 'full');
    const messageIds = ((thread.messages || []) as Array<{ id?: string }>)
      .map((message) => String(message.id || ''))
      .filter(Boolean)
      .filter((messageId) => !seenMessageIds.has(messageId))
      .slice(0, RELATED_GMAIL_MESSAGE_LIMIT);

    const evidence: EvidenceSource[] = [];
    for (const messageId of messageIds) {
      const item = await collectGmailMessageEvidence({
        gmail,
        gmailMessageId: messageId,
        sourceType: 'gmail_thread',
        label: 'Related Gmail thread message',
        maxAttachments: 2,
      }).catch(() => null);
      if (!item) continue;
      seenMessageIds.add(messageId);
      evidence.push(item);
    }
    return evidence;
  } catch {
    return [];
  }
}

async function collectRelatedGmailEvidence(
  params: ReviewQueueSuggestionParams,
  primaryEvidence: EvidenceSource[],
  seenMessageIds: Set<string>,
): Promise<{ evidence: EvidenceSource[]; queries: string[] }> {
  const queries = buildRelatedGmailQueries(buildSearchClues(params, primaryEvidence));
  if (queries.length === 0) return { evidence: [], queries: [] };

  const gmail = params.accessToken 
    ? getGmailClient(params.accessToken)
    : await getGmailClientForUser(params.userId).catch(() => null);

  if (!gmail) return { evidence: [], queries: [] };

  const messageIds: string[] = [];

  for (const query of queries) {
    try {
      const matches = await listMessages(gmail, query, 5);
      for (const match of matches) {
        if (!match.id || seenMessageIds.has(match.id)) continue;
        seenMessageIds.add(match.id);
        messageIds.push(match.id);
        if (messageIds.length >= RELATED_GMAIL_MESSAGE_LIMIT) break;
      }
    } catch {
      /* keep best-effort search */
    }

    if (messageIds.length >= RELATED_GMAIL_MESSAGE_LIMIT) break;
  }

  const evidence: EvidenceSource[] = [];
  for (const messageId of messageIds) {
    const item = await collectGmailMessageEvidence({
      gmail,
      gmailMessageId: messageId,
      sourceType: 'gmail_related',
      label: 'Matched Gmail search result',
      maxAttachments: 1,
    }).catch(() => null);
    if (item) evidence.push(item);
  }

  return { evidence, queries };
}

function buildFlowInput(params: ReviewQueueSuggestionParams, evidence: EvidenceSource[]) {
  return {
    contentRaw: clipText(params.contentRaw || ''),
    isExpense: params.kind === 'expense',
    current: {
      invoiceNumber: params.current.invoiceNumber || null,
      amount: params.current.amount || 0,
      vat: params.current.vat || 0,
      totalAmount: params.current.totalAmount || 0,
      taxId: params.current.taxId || null,
      date: params.recordDate || null,
    },
    recordHints: {
      title: params.title || null,
      senderEmail: normalizeEmail(params.senderEmail) || params.senderEmail || null,
      recordDate: params.recordDate || null,
    },
    evidence: evidence.map((item) => ({
      sourceType: item.sourceType,
      label: item.label,
      text: item.text,
      quickExtract: item.quickExtract,
    })),
    validationFindings: (params.validationFindings || []).map((finding) => ({
      code: finding.code,
      field: finding.field,
      message: finding.message,
      fixability: finding.fixability,
    })),
  };
}

export async function findReviewQueueFieldSuggestions(
  params: ReviewQueueSuggestionParams,
): Promise<ReviewQueueSuggestionResult> {
  const seenMessageIds = new Set<string>();
  if (params.gmailMessageId?.trim()) {
    seenMessageIds.add(params.gmailMessageId.trim());
  }

  const evidence: EvidenceSource[] = [];
  if (!params.gmailOnly) {
    const scanJobEvidence = await collectLinkedScanJobEvidence(params.linkedScanJob, params.accessToken);
    if (scanJobEvidence) evidence.push(scanJobEvidence);
  }

  let linkedGmailEvidence: EvidenceSource | null = null;
  if (params.gmailMessageId?.trim()) {
    const gmail = params.accessToken 
      ? getGmailClient(params.accessToken)
      : await getGmailClientForUser(params.userId).catch(() => null);

    if (gmail) {
      linkedGmailEvidence = await collectGmailMessageEvidence({
        gmail,
        gmailMessageId: params.gmailMessageId.trim(),
        sourceType: 'gmail_message',
        label: 'Linked Gmail message',
        maxAttachments: 4,
      }).catch(() => null);
      if (linkedGmailEvidence) evidence.push(linkedGmailEvidence);
    }
  }

  const contentEvidence = await collectContentRawEvidence(params.contentRaw);
  if (contentEvidence) evidence.push(contentEvidence);

  if (!params.gmailOnly) {
    const driveEvidence = await collectDriveFileEvidence(params.userId, params.accessToken, params.driveFileId);
    if (driveEvidence) evidence.push(driveEvidence);
  }

  const threadEvidence = await collectThreadEvidence(params.userId, params.accessToken, linkedGmailEvidence, seenMessageIds);
  evidence.push(...threadEvidence);

  const related = await collectRelatedGmailEvidence(params, evidence, seenMessageIds);
  evidence.push(...related.evidence);

  if (evidence.length === 0) {
    return {
      suggested: {},
      fillsGaps: {},
      meta: {
        sourceCount: 0,
        textChars: 0,
        attachmentsScanned: 0,
        attachmentFileNames: [],
        gmailMessagesScanned: [],
        gmailQueries: related.queries,
        sourceLabels: [],
      },
    };
  }

  const suggested = await fixMissingFieldsFlow(buildFlowInput(params, evidence));
  const fillsGaps = computeGapFills(params.current, suggested);

  return {
    suggested,
    fillsGaps,
    meta: {
      sourceCount: evidence.length,
      textChars: evidence.reduce((sum, item) => sum + item.text.length, 0),
      attachmentsScanned: evidence.reduce((sum, item) => sum + item.attachmentsScanned, 0),
      attachmentFileNames: uniqueStrings(evidence.flatMap((item) => item.attachmentFileNames)),
      gmailMessagesScanned: uniqueStrings(
        evidence.map((item) => item.gmailMessageId || null),
      ),
      gmailQueries: related.queries,
      sourceLabels: evidence.map((item) => item.label),
    },
  };
}
