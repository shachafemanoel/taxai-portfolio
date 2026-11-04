import { Buffer } from 'node:buffer';
import type { gmail_v1 } from 'googleapis';
import { ExtractedInvoiceSchema } from '../ai/schemas/extracted-invoice';
import { getGoogleDriveFolderId } from '@/lib/env/server-app-hosting-env';
import { isGmailUnauthorizedError } from './access-token';
import { getGmailClient, getGmailClientForUser, listMessages, getMessageDetails } from './client';
import { extractInvoiceMetadata, getAttachment } from './parser';
import { extractGmailPlainText } from './body-utils';
import { gmailInvoiceScanScopeSuffix, isEmailFromAccountant } from './search-scope';
import {
  GMAIL_SCANNABLE_ATTACHMENT_QUERY,
  buildAllGmailDiscoveryQueries,
  buildGmailFallbackScanQuery,
} from './search-queries';
import { isScannableInvoiceAttachmentMime } from './attachment-mimes';
import {
  classifyGmailAttachmentRole,
  isTaxComplianceArchiveDocumentText,
  isWithholdingTaxDocumentText,
} from './attachment-classifier';
import {
  getDomainCategory,
  buildTransactionTitleFromEmail,
} from './domain-classifier';
import {
  triageEmailBatch,
  buildTriageItem,
  triageIntentToPreliminaryType,
  type EmailTriageResult,
} from './triage-agent';
import { uploadBufferToFirebaseStorage } from '@/lib/firebase/storage';
import { checkAndNotifyThreshold } from '@/lib/notifications/threshold-notifier';
import { normalizeFreelancerOpsProfile } from '@/lib/freelancer-ops/profile';

export { GMAIL_SCANNABLE_ATTACHMENT_QUERY } from './search-queries';
import {
  createInvoiceFirebase,
  createExpenseFirebase,
  updateInvoiceFirebase,
  updateExpenseFirebase,
  listInvoicesFirebase,
  listExpensesFirebase,
  getSettingsFirebase,
} from '../firebase/app-data';
import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import { loadKnownSenderEmailSets } from '@/lib/settings/known-sender-emails';
import { getDriveClient, getMonthlyFolderId, uploadFileToDrive } from '../drive/client';
import { ExtractedInvoice, analyzeDocument } from '../ai/processor';
import { extractFromText, extractNetPaymentFromText } from '../ai/text-parser';
import { preprocessDocumentForAnalysis } from '@/lib/ai/document-preprocess';
import { normalizeIsraeliVatLine } from '../vat/normalize-vat-amounts';
import { applyIsraeliFinancialExtraction } from '@/lib/vat/israeli-financial-lines';
import { attemptAutoRepairExtractedRecord } from '@/lib/review-queue/repair';
import { InvoiceValidationService } from '@/lib/invoice-processing/invoice-validation-service';
import type { FinalRecordKind, NormalizedInvoice, UploadRequest, ScanJobSource, UploadRequestContext } from '@/lib/invoice-processing/types';
import { createUploadScanOrchestrator, processGmailAttachmentAsScanJob } from '@/lib/invoice-processing/scan-orchestrator';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import { dateToPeriod } from '@/lib/vat/normalize-vat-amounts';
import { recalculateVatSession } from '@/lib/vat/vat-session-worker';
import {
  ensureOnePrimary,
  makeRelatedFile,
  type RelatedFile,
  type RelatedFileRole,
} from '@/lib/documents/related-files';

export interface SenderConfig {
  name: string;
  query: string;
  type: 'income' | 'expense';
}

export interface ScannedMessageAttachment {
  filename: string;
  mimeType: string;
  size: number;
}

export interface ScannedMessage {
  messageId: string;
  threadId?: string;
  subject: string;
  senderEmail: string;
  senderName: string;
  date: string;
  attachments: ScannedMessageAttachment[];
  attachmentCount: number;
  hasMultipleFiles: boolean;
  hasWithholdingTax: boolean;
  preliminaryType: 'income' | 'expense' | 'unknown';
  matchedKeywords: string[];
  /** Suggested category (from AI triage or domain rules) */
  suggestedCategory?: string | null;
  /** Full result from the EmailTriageAgent (confidence, reason, intent) */
  triageResult?: EmailTriageResult | null;
}

const formatDateForGmail = (date: Date) =>
  date.toISOString().split('T')[0].replace(/-/g, '/');

/** Gmail API max results per list call (batches × this ≈ discovery ceiling). */
const GMAIL_LIST_PAGE_SIZE = 250;

const TAX_ARCHIVE_CATEGORY = 'דוחות ומסמכי מס';
const TAX_ARCHIVE_AI_STATUS = 'TAX_ARCHIVE';

export { isScannableInvoiceAttachmentMime } from './attachment-mimes';

export type InvoiceImportContext = {
  knownIncomeEmails: Set<string>;
  knownExpenseEmails: Set<string>;
  userNames: string[];
  ownerTaxId?: string;
  accountantEmail?: string;
};

/** הגדרות לסריקת חשבוניות: רשימות סיווג + אימייל רואה חשבון (לסינון) */
export async function loadInvoiceImportContext(userId: string): Promise<InvoiceImportContext> {
  const { knownIncomeEmails, knownExpenseEmails } = await loadKnownSenderEmailSets(userId);
  let userNames: string[] = [];
  let ownerTaxId: string | undefined;
  let accountantEmail: string | undefined;

  try {
    const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
    if (settings?.userName) userNames = [String(settings.userName)];
    if (settings?.userNameHebrew) userNames.push(String(settings.userNameHebrew));
    const tax = settings?.ownerTaxId ?? settings?.taxId;
    if (tax != null && String(tax).trim()) ownerTaxId = String(tax).trim();
    if (settings?.accountantEmail && String(settings.accountantEmail).trim()) {
      accountantEmail = String(settings.accountantEmail).trim();
    }
  } catch {
    /* ignore */
  }

  return {
    knownIncomeEmails,
    knownExpenseEmails,
    userNames: [...new Set(userNames.map((name) => name.trim()).filter(Boolean))],
    ownerTaxId,
    accountantEmail,
  };
}

async function getExistingGmailAttachmentKeys(userId: string): Promise<Set<string>> {
  const keys = new Set<string>();

  // Use targeted Firestore queries instead of loading all records.
  // Queries: invoices where gmailMessageId != null, expenses where gmailMessageId != null.
  const firestore = getFirebaseAdminFirestore();
  if (firestore) {
    const u = firestore.collection('users').doc(userId);
    const [invSnap, expSnap] = await Promise.all([
      u.collection('invoices')
        .where('gmailMessageId', '!=', null)
        .select('gmailMessageId', 'gmailAttachmentId')
        .get(),
      u.collection('expenses')
        .where('gmailMessageId', '!=', null)
        .select('gmailMessageId', 'gmailAttachmentId')
        .get(),
    ]);
    for (const doc of [...invSnap.docs, ...expSnap.docs]) {
      const { gmailMessageId, gmailAttachmentId } = doc.data();
      // Soft-deleted records still count as "seen": a user who deleted an
      // auto-imported document must not have it resurrected by the next
      // gmail-hunt run. The tombstone is the source of truth.
      if (gmailMessageId) {
        keys.add(`gmail:${gmailMessageId}`);
        if (gmailAttachmentId) keys.add(`gmail:${gmailMessageId}:${gmailAttachmentId}`);
      }
    }
    return keys;
  }

  const invoices = [];
  const expenses = [];
  const pageSize = 500;
  let page = 1;
  for (;;) {
    const result = await listInvoicesFirebase(userId, { page, limit: pageSize });
    invoices.push(...result.invoices);
    if (invoices.length >= result.total || result.invoices.length < pageSize) break;
    page += 1;
  }
  page = 1;
  for (;;) {
    const result = await listExpensesFirebase(userId, { page, limit: pageSize });
    expenses.push(...result.expenses);
    if (expenses.length >= result.total || result.expenses.length < pageSize) break;
    page += 1;
  }

  for (const inv of invoices) {
    const invAny = inv as any;
    if (invAny.gmailMessageId) {
      keys.add(`gmail:${invAny.gmailMessageId}`);
      if (invAny.gmailAttachmentId) {
        keys.add(`gmail:${invAny.gmailMessageId}:${invAny.gmailAttachmentId}`);
      }
    }
  }

  for (const exp of expenses) {
    const expAny = exp as any;
    if (expAny.gmailMessageId) {
      keys.add(`gmail:${expAny.gmailMessageId}`);
      if (expAny.gmailAttachmentId) {
        keys.add(`gmail:${expAny.gmailMessageId}:${expAny.gmailAttachmentId}`);
      }
    }
  }

  // Also check ScanJobs so we don't re-import while processing
  const scanJobs = await new ScanJobRepository().listRecent(userId, 1000);
  for (const job of scanJobs) {
    if (job.source === 'gmail' && job.sourceRef) {
      keys.add(job.sourceRef);
    }
  }

  return keys;
}

/**
 * Fast regex-only analysis for import.
 * AI analysis happens later via /api/analyze-all.
 */
function analyzeTextFast(rawText: string): { data: Partial<ExtractedInvoice>; status: string } {
  try {
    const regexData = extractFromText(rawText);
    if (regexData.totalAmount && regexData.totalAmount > 0) {
      return { data: regexData, status: 'REGEX_PARSED' };
    }
  } catch (err) {
    console.warn('Regex parsing failed:', (err as Error).message);
  }
  return { data: {}, status: 'PENDING_AI' };
}

function normalizeExtractedFinancials<T extends Partial<ExtractedInvoice>>(ex: T): T {
  const total = ex.totalAmount ?? 0;
  const amount = ex.amount ?? 0;
  const vat = ex.vat ?? 0;
  if (total <= 0 && amount <= 0 && vat <= 0) return ex;
  const n = normalizeIsraeliVatLine({
    amount,
    vat,
    totalAmount: total,
    currency: ex.currency,
  });
  return { ...ex, amount: n.amount, vat: n.vat, totalAmount: n.totalAmount };
}

function applyPrimaryInvoiceFinancials<T extends Partial<ExtractedInvoice>>(
  extracted: T,
  primaryText: string,
): T {
  const repaired = applyIsraeliFinancialExtraction(extracted as T & {
    amount?: number;
    vat?: number;
    totalAmount?: number;
    currency?: string;
  }, primaryText, {
    currency: extracted.currency || 'ILS',
    sourceRole: 'primary_invoice',
  });
  return repaired.data;
}

function buildNormalizedImportCandidate(
  kind: FinalRecordKind,
  extracted: Partial<ExtractedInvoice>,
): NormalizedInvoice {
  return {
    documentType: 'invoice',
    language: 'mixed',
    supplierName: extracted.senderName || null,
    issuerName: extracted.senderName || null,
    recipientName: null,
    recipientTaxId: null,
    invoiceNumber: extracted.invoiceNumber || null,
    invoiceDate: extracted.date || null,
    currency: extracted.currency || 'ILS',
    subtotal: extracted.amount ?? null,
    taxAmount: extracted.vat ?? null,
    totalAmount: extracted.totalAmount ?? null,
    withholdingTax: extracted.withholdingTax ?? null,
    issuerTaxId: extracted.senderTaxId || null,
    category: extracted.category || null,
    branch: null,
    address: null,
    lineItems: [],
    serviceDescription: null,
    paymentDetails: null,
    confidence: {
      ocr: 1,
      postProcess: 1,
    },
    issues: [],
    isIncome: kind === 'invoice',
  };
}

/**
 * VAT reports, tax declarations, withholding summaries, etc.
 * These are stored as archival expenses (not skipped) so users can keep tax paperwork next to invoices.
 */
function isTaxComplianceArchiveDocument(rawText: string, subject: string, filename = ''): boolean {
  return isTaxComplianceArchiveDocumentText(rawText, subject, filename);
}

/**
 * Returns true if the document is a withholding tax certificate (ניכוי מס במקור).
 * These typically appear as separate files in multi-attachment emails.
 */
function isWithholdingTaxDocument(rawText: string, filename: string): boolean {
  return isWithholdingTaxDocumentText(rawText, filename);
}

/**
 * Extract the keywords that matched in a message for scan preview display.
 */
function extractMatchedKeywords(subject: string, from: string, attachmentNames: string[]): string[] {
  const combined = (subject + ' ' + from + ' ' + attachmentNames.join(' ')).toLowerCase();
  const keywords: string[] = [];

  const checks: [RegExp, string][] = [
    [/חשבונית/, 'חשבונית'],
    [/קבלה/, 'קבלה'],
    [/אסמכתא/, 'אסמכתא'],
    [/חשבונית\s*מס/, 'חשבונית מס'],
    [/דרישת\s*תשלום/, 'דרישת תשלום'],
    [/חשבון\s*לתשלום/, 'חשבון לתשלום'],
    [/ניכוי\s*מס/, 'ניכוי מס'],
    [/דוח\s*מע[״"']מ/, 'דוח מע״מ'],
    [/invoice/i, 'invoice'],
    [/receipt/i, 'receipt'],
    [/tax\s*invoice/i, 'tax invoice'],
    [/billing/i, 'billing'],
    [/תשלום/, 'תשלום'],
    [/הזמנה/, 'הזמנה'],
    [/payment/i, 'payment'],
    [/order\s*confirmation/i, 'order confirmation'],
    [/credit\s*note/i, 'credit note'],
    [/withholding/i, 'withholding'],
    [/vat\s*return/i, 'vat return'],
  ];

  for (const [pattern, label] of checks) {
    if (pattern.test(combined)) keywords.push(label);
  }

  if (attachmentNames.some((n) => /\.pdf$/i.test(n))) keywords.push('PDF');
  if (attachmentNames.some((n) => /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(n))) {
    keywords.push('תמונה');
  }

  return keywords;
}

async function listMessagesMergedBatches(
  gmail: Parameters<typeof listMessages>[0],
  queries: string[],
  maxResultsPerQuery: number,
): Promise<{ id: string }[]> {
  const merged: { id: string }[] = [];
  for (const q of queries) {
    try {
      const msgs = await listMessages(gmail, q, maxResultsPerQuery);
      merged.push(...msgs);
    } catch (err) {
      if (isGmailUnauthorizedError(err)) throw err;
      console.warn('[gmail] search batch failed:', err);
    }
  }
  return merged;
}

/**
 * Scan Gmail messages and return metadata for preview — does NOT save anything.
 * The user can then decide which messages to import.
 */
export async function scanGmailMessages(
  accessToken: string | undefined,
  userId: string,
  startDate: Date,
  endDate: Date,
  senders?: SenderConfig[],
): Promise<{ messages: ScannedMessage[]; alreadyImported: number }> {
  const gmail = accessToken 
    ? getGmailClient(accessToken)
    : await getGmailClientForUser(userId);

  const existingKeys = await getExistingGmailAttachmentKeys(userId);

  const { knownIncomeEmails, knownExpenseEmails, userNames, accountantEmail } =
    await loadInvoiceImportContext(userId);
  const inboxScope = gmailInvoiceScanScopeSuffix(accountantEmail);

  const dateFilter = `after:${formatDateForGmail(startDate)} before:${formatDateForGmail(endDate)}`;
  let allMessageIds: { id: string }[] = [];

  if (senders && senders.length > 0) {
    for (const sender of senders) {
      try {
        const query = `${dateFilter} ${sender.query} has:attachment ${GMAIL_SCANNABLE_ATTACHMENT_QUERY}${inboxScope}`;
        const msgs = await listMessages(gmail, query, GMAIL_LIST_PAGE_SIZE);
        allMessageIds.push(...msgs);
      } catch (err) {
        if (isGmailUnauthorizedError(err)) throw err;
        console.warn('Scan query failed for sender:', sender.name, err);
      }
    }
  } else {
    const batches = buildAllGmailDiscoveryQueries(dateFilter, inboxScope);
    try {
      allMessageIds = await listMessagesMergedBatches(gmail, batches, GMAIL_LIST_PAGE_SIZE);
    } catch (err) {
      if (isGmailUnauthorizedError(err)) throw err;
      allMessageIds = [];
    }
    if (allMessageIds.length === 0) {
      try {
        allMessageIds = await listMessages(
          gmail,
          buildGmailFallbackScanQuery(dateFilter, inboxScope),
          GMAIL_LIST_PAGE_SIZE,
        );
      } catch (err) {
        if (isGmailUnauthorizedError(err)) throw err;
        console.warn('[gmail scan] fallback query failed:', err);
      }
    }
  }

  // Deduplicate (multiple discovery batches return overlapping threads)
  const uniqueIds = [...new Map(allMessageIds.map((m) => [m.id, m])).values()];

  let alreadyImported = 0;

  // --- Phase 1: collect raw metadata for all new messages ---
  type RawMsgMeta = {
    msgId: string;
    details: Awaited<ReturnType<typeof getMessageDetails>>;
    metadata: ReturnType<typeof extractInvoiceMetadata>;
    scannableAttachments: ReturnType<typeof extractInvoiceMetadata>['attachments'];
    attachmentNames: string[];
    matchedKeywords: string[];
    hasWithholdingTax: boolean;
    knownType: 'income' | 'expense' | 'unknown';
  };

  const rawMetas: RawMsgMeta[] = [];

  // Concurrency-limited Gmail API fetching — avoids rate limits while cutting
  // sequential round-trip latency from O(N) to O(N/CONCURRENCY).
  const GMAIL_FETCH_CONCURRENCY = 5;
  const pendingIds = uniqueIds.filter((msg) => {
    if (existingKeys.has(`gmail:${msg.id}`)) {
      alreadyImported++;
      return false;
    }
    return true;
  });

  for (let i = 0; i < pendingIds.length; i += GMAIL_FETCH_CONCURRENCY) {
    const chunk = pendingIds.slice(i, i + GMAIL_FETCH_CONCURRENCY);
    const chunkResults = await Promise.allSettled(
      chunk.map(async (msg) => {
        const details = await getMessageDetails(gmail, msg.id);
        const metadata = extractInvoiceMetadata(details);

        if (isEmailFromAccountant(metadata.senderEmail, accountantEmail)) {
          return null;
        }

        const scannableAttachments = metadata.attachments.filter((a) =>
          isScannableInvoiceAttachmentMime(a.mimeType),
        );

        if (scannableAttachments.length > 0) {
          // Only skip if ALL attachments have been processed
          const allImported = scannableAttachments.every((a) =>
            existingKeys.has(`gmail:${msg.id}:${a.id}`)
          );
          if (allImported) {
            return 'already_imported' as const;
          }
        }

        const attachmentNames = metadata.attachments.map((a) => a.filename);
        const matchedKeywords = extractMatchedKeywords(
          metadata.subject || '',
          metadata.senderEmail || '',
          attachmentNames,
        );

        const hasWithholdingTax = scannableAttachments.some((a) =>
          isWithholdingTaxDocument('', a.filename),
        );

        // High-confidence known-sender check (user-curated lists take priority over AI)
        const emailLower = (metadata.senderEmail || '').toLowerCase();
        const emailMatch = emailLower.match(/<([^>]+)>/);
        const cleanEmail = emailMatch ? emailMatch[1] : emailLower;
        let knownType: 'income' | 'expense' | 'unknown' = 'unknown';

        if (knownIncomeEmails.has(cleanEmail)) {
          knownType = 'income';
        } else if (knownExpenseEmails.has(cleanEmail)) {
          knownType = 'expense';
        } else if (senders) {
          const matchedSender = senders.find((s) =>
            metadata.senderEmail?.toLowerCase().includes(s.query.toLowerCase()),
          );
          if (matchedSender) knownType = matchedSender.type;
        }

        return { msgId: msg.id, details, metadata, scannableAttachments, attachmentNames, matchedKeywords, hasWithholdingTax, knownType } satisfies RawMsgMeta;
      }),
    );

    for (const result of chunkResults) {
      if (result.status === 'rejected') {
        if (isGmailUnauthorizedError(result.reason)) throw result.reason;
        console.warn('Failed to scan message:', result.reason);
      } else if (result.value === null) {
        // accountant email — skip
      } else if (result.value === 'already_imported') {
        alreadyImported++;
      } else {
        rawMetas.push(result.value);
      }
    }
  }

  // --- Phase 2: AI triage on unknowns (batched, one round-trip per 20 emails) ---
  const unknownMetas = rawMetas.filter((m) => m.knownType === 'unknown');
  const triageItems = unknownMetas.map((m) =>
    buildTriageItem(
      m.msgId,
      m.metadata.subject || '',
      m.metadata.senderEmail || '',
      m.metadata.senderName || '',
      m.attachmentNames,
      undefined,
    ),
  );

  const userName = userNames[0];
  const userNameHebrew = userNames[1];
  const triageMap = await triageEmailBatch(triageItems, { userName, userNameHebrew });

  // --- Phase 3: assemble ScannedMessage[] ---
  const scannedMessages: ScannedMessage[] = [];

  for (const m of rawMetas) {
    const triage = triageMap.get(m.msgId) ?? null;

    let preliminaryType: 'income' | 'expense' | 'unknown';
    if (m.knownType !== 'unknown') {
      // User-curated lists win
      preliminaryType = m.knownType;
    } else if (triage) {
      preliminaryType = triageIntentToPreliminaryType(triage.intent);
    } else {
      preliminaryType = 'unknown';
    }

    // Category: prefer AI triage result, fall back to domain rules
    const domainCategory = getDomainCategory(m.metadata.senderEmail || '');
    const suggestedCategory = (triage?.suggestedCategory) || domainCategory || null;

    scannedMessages.push({
      messageId: m.msgId,
      threadId: (m.details as any).threadId || undefined,
      subject: m.metadata.subject || '(ללא נושא)',
      senderEmail: m.metadata.senderEmail || '',
      senderName: m.metadata.senderName || '',
      date: m.metadata.date ? new Date(m.metadata.date).toISOString().slice(0, 10) : '',
      attachments: m.metadata.attachments.map((a) => ({
        filename: a.filename,
        mimeType: a.mimeType,
        size: a.size,
      })),
      attachmentCount: m.metadata.attachments.length,
      hasMultipleFiles: m.scannableAttachments.length > 1,
      hasWithholdingTax: m.hasWithholdingTax,
      preliminaryType,
      matchedKeywords: m.matchedKeywords,
      suggestedCategory,
      triageResult: triage,
    });
  }

  return { messages: scannedMessages, alreadyImported };
}

function safeGmailDriveFileName(
  msgId: string,
  attachment: { id: string; filename: string; mimeType: string },
) {
  const base = (attachment.filename || '').replace(/[/\\?%*:|"<>]/g, '_').trim();
  if (base && /\.[a-z0-9]{2,8}$/i.test(base)) return base.slice(0, 200);
  const sub =
    attachment.mimeType === 'application/pdf'
      ? 'pdf'
      : attachment.mimeType.startsWith('image/')
        ? (attachment.mimeType.split('/')[1]?.split('+')[0] || 'jpg').replace(/[^a-z0-9]/gi, '')
        : 'bin';
  return `gmail_${msgId}_${attachment.id}.${sub}`.slice(0, 200);
}

async function persistGmailExpenseRecord(
  userId: string,
  data: {
    description: string;
    senderEmail: string;
    amount: number;
    vat: number;
    totalAmount: number;
    currency: string;
    date: Date;
    category: string | null;
    aiStatus: string;
    invoiceNumber: string | null;
    supplierTaxId: string | null;
    contentRaw: string;
    driveFileId?: string | null;
    imageUrl?: string | null;
    gmailMessageId: string;
    gmailThreadId?: string | null;
    emailSubject?: string | null;
    summary?: string | null;
    withholdingTax?: number | null;
    /** Explicit transaction direction derived from AI + user-curated classification */
    transactionType?: 'incoming' | 'outgoing';
    /** Firebase Storage URL for the original attachment */
    storageUrl?: string | null;
    /** Firebase Storage path for authenticated mobile file serving */
    storagePath?: string | null;
    /** Allocation number extracted from the document (mispar haktza'a) */
    allocationNumber?: string | null;
    needsReview?: boolean;
    reviewMeta?: { warnings?: string[]; reviewReasons?: string[] };
    relatedFiles?: RelatedFile[];
  },
  rescanTarget?: { id: string; type: 'invoice' | 'expense' } | null,
) {
  if (rescanTarget) {
    const baseUpdate = {
      amount: data.amount,
      vat: data.vat,
      totalAmount: data.totalAmount,
      currency: data.currency,
      date: data.date.toISOString(),
      category: data.category,
      aiStatus: data.aiStatus,
      invoiceNumber: data.invoiceNumber,
      contentRaw: data.contentRaw,
      summary: data.summary ?? null,
      withholdingTax: data.withholdingTax ?? null,
      relatedFiles: data.relatedFiles,
    };
    if (rescanTarget.type === 'expense') {
      await updateExpenseFirebase(userId, rescanTarget.id, {
        ...baseUpdate,
        description: data.description,
        senderEmail: data.senderEmail,
        supplierTaxId: data.supplierTaxId,
      });
    } else {
      await updateInvoiceFirebase(userId, rescanTarget.id, {
        ...baseUpdate,
        senderName: data.description,
        senderEmail: data.senderEmail,
        senderTaxId: data.supplierTaxId,
      });
    }
  } else {
    await createExpenseFirebase(userId, {
      ...data,
      transactionType: data.transactionType ?? 'outgoing',
      needsReview: data.needsReview ?? false,
      reviewMeta: data.reviewMeta ?? null,
    });
  }
  
  const period = dateToPeriod(data.date);
  recalculateVatSession(userId, period).catch((err) => {
    console.error('[vat-session] Worker failed for expense:', err);
  });
}

async function persistGmailInvoiceRecord(
  userId: string,
  data: {
    senderEmail: string;
    senderName: string;
    amount: number;
    vat: number;
    totalAmount: number;
    currency: string;
    date: Date;
    period: string;
    category: string | null;
    aiStatus: string;
    invoiceNumber: string | null;
    senderTaxId: string | null;
    contentRaw: string;
    driveFileId?: string | null;
    driveFileUrl?: string | null;
    gmailMessageId: string;
    gmailThreadId?: string | null;
    emailSubject?: string | null;
    summary?: string | null;
    withholdingTax?: number | null;
    /** Explicit transaction direction — always 'incoming' for invoices */
    transactionType?: 'incoming' | 'outgoing';
    /** Firebase Storage URL for the original attachment */
    storageUrl?: string | null;
    /** Firebase Storage path for authenticated mobile file serving */
    storagePath?: string | null;
    /** Allocation number extracted from the document (mispar haktza'a) */
    allocationNumber?: string | null;
    needsReview?: boolean;
    reviewMeta?: { warnings?: string[]; reviewReasons?: string[] };
    relatedFiles?: RelatedFile[];
  },
  rescanTarget?: { id: string; type: 'invoice' | 'expense' } | null,
) {
  if (rescanTarget) {
    const baseUpdate = {
      amount: data.amount,
      vat: data.vat,
      totalAmount: data.totalAmount,
      currency: data.currency,
      date: data.date.toISOString(),
      category: data.category,
      aiStatus: data.aiStatus,
      invoiceNumber: data.invoiceNumber,
      contentRaw: data.contentRaw,
      summary: data.summary ?? null,
      withholdingTax: data.withholdingTax ?? null,
      relatedFiles: data.relatedFiles,
    };
    if (rescanTarget.type === 'invoice') {
      await updateInvoiceFirebase(userId, rescanTarget.id, {
        ...baseUpdate,
        senderName: data.senderName,
        senderEmail: data.senderEmail,
        senderTaxId: data.senderTaxId,
      });
    } else {
      await updateExpenseFirebase(userId, rescanTarget.id, {
        ...baseUpdate,
        description: data.senderName,
        senderEmail: data.senderEmail,
        supplierTaxId: data.senderTaxId,
      });
    }
  } else {
    await createInvoiceFirebase(userId, {
      ...data,
      transactionType: data.transactionType ?? 'incoming',
      needsReview: data.needsReview ?? false,
      reviewMeta: data.reviewMeta ?? null,
    });
  }
  
  const vatPeriod = dateToPeriod(data.date);
  recalculateVatSession(userId, vatPeriod).catch((err) => {
    console.error('[vat-session] Worker failed for invoice:', err);
  });
}

/**
 * Upload a Gmail attachment buffer to Firebase Storage as a mirrored copy.
 * Path: users/{userId}/gmail/{messageId}/{attachmentId}/{safeFilename}
 * Falls back gracefully if Storage is unavailable.
 */
async function mirrorAttachmentToStorage(
  userId: string,
  msgId: string,
  attachment: { id: string; filename: string; mimeType: string },
  buffer: Buffer,
): Promise<{ storageUrl: string | null; storagePath: string | null }> {
  try {
    const safeFilename = (attachment.filename || 'attachment')
      .replace(/[^a-zA-Z0-9._\-א-ת ]/g, '_')
      .slice(0, 200);
    const subPath = `${msgId}/${attachment.id}/${safeFilename}`;
    const result = await uploadBufferToFirebaseStorage({
      userId,
      folder: 'gmail',
      fileName: safeFilename,
      buffer,
      contentType: attachment.mimeType || 'application/octet-stream',
      subPath,
    });
    return {
      storageUrl: result?.publicUrl ?? result?.gsUrl ?? null,
      storagePath: result?.path ?? null,
    };
  } catch (err) {
    console.warn(`[gmail/import] Firebase Storage mirror failed for ${msgId}/${attachment.id}:`, err);
    return { storageUrl: null, storagePath: null };
  }
}

/**
 * Store an email body text as a .txt artifact in Firebase Storage.
 * Used for text-only emails (no scannable attachment) so the source document
 * is always retrievable through the mobile authenticated file API.
 */
async function mirrorEmailBodyToStorage(
  userId: string,
  msgId: string,
  bodyText: string,
  subject: string,
): Promise<{ storageUrl: string | null; storagePath: string | null }> {
  if (!bodyText.trim()) return { storageUrl: null, storagePath: null };
  try {
    const content = `Subject: ${subject}\n\n${bodyText}`;
    const buffer = Buffer.from(content, 'utf-8');
    const subPath = `${msgId}/email_body.txt`;
    const result = await uploadBufferToFirebaseStorage({
      userId,
      folder: 'text_artifacts',
      fileName: 'email_body.txt',
      buffer,
      contentType: 'text/plain; charset=utf-8',
      subPath,
    });
    return {
      storageUrl: result?.publicUrl ?? result?.gsUrl ?? null,
      storagePath: result?.path ?? null,
    };
  } catch (err) {
    console.warn(`[gmail/import] email body Storage mirror failed for ${msgId}:`, err);
    return { storageUrl: null, storagePath: null };
  }
}

/**
 * After persisting a new income (invoice) record, check if the user's annual
 * revenue has crossed an Osek Patur threshold band and write a Firestore
 * notification if so. Fire-and-forget — errors are suppressed.
 */
async function maybeNotifyThreshold(userId: string): Promise<void> {
  try {
    const { getSettingsFirebase, listInvoicesFirebase } = await import('@/lib/firebase/app-data');
    const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
    const profile = normalizeFreelancerOpsProfile(settings);
    if (profile.businessType !== 'osek_patur' && profile.businessType !== 'esek_zair') return;

    const year = new Date().getUTCFullYear();
    const { invoices } = await listInvoicesFirebase(userId, { page: 1, limit: 10_000 });
    const annualRevenue = invoices
      .filter((inv) => {
        if (inv.isDeleted === true) return false;
        const d = inv.date ? new Date(String(inv.date)) : null;
        return d && !Number.isNaN(d.getTime()) && d.getUTCFullYear() === year;
      })
      .reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);

    await checkAndNotifyThreshold({
      userId,
      businessType: profile.businessType,
      annualRevenue,
    });
  } catch (err) {
    console.warn('[gmail/import] Threshold notification check failed:', err);
  }
}

/**
 * Process a single Gmail message, grouping scannable attachments (PDF + images) into ONE record.
 * Withholding tax documents are detected separately and merged into the main record.
 * VAT / tax compliance PDFs are kept as archival text (+ Drive) alongside invoices when mixed.
 *
 * @param triageHint - Optional triage result from the EmailTriageAgent (from scan phase).
 *   When present, its intent is used as an additional signal in canonicalClassifyRecord.
 */
async function processMessage(
  gmail: any,
  msgId: string,
  accessToken: string | undefined,
  userId: string,
  recordType: 'income' | 'expense',
  knownIncomeEmails: Set<string>,
  knownExpenseEmails: Set<string>,
  userNames: string[],
  ownerTaxId?: string,
  senderNameOverride?: string,
  accountantEmail?: string,
  triageHint?: EmailTriageResult | null,
  rescanTarget?: { id: string; type: 'invoice' | 'expense' } | null,
) {
  const details = await getMessageDetails(gmail, msgId);
  const metadata = extractInvoiceMetadata(details);
  const emailBodyText = extractGmailPlainText(details);
  const gmailThreadId: string | null = (details as any).threadId || null;
  const emailSubject: string | null = metadata.subject || null;

  if (isEmailFromAccountant(metadata.senderEmail, accountantEmail)) {
    return;
  }

  const scannableAttachments = metadata.attachments.filter((a) =>
    isScannableInvoiceAttachmentMime(a.mimeType),
  );

  const senderName = senderNameOverride || metadata.senderName;
  const rootFolderId = getGoogleDriveFolderId();
  const drive =
    accessToken && rootFolderId ? getDriveClient(accessToken) : null;

  // If no scannable attachments, try subject + body only
  if (scannableAttachments.length === 0) {
    const invoiceDate = new Date(metadata.date);
    const period = invoiceDate.toISOString().slice(0, 7);
    const textToAnalyze = [metadata.subject || '', emailBodyText].filter(Boolean).join('\n\n');

    if (isTaxComplianceArchiveDocument(textToAnalyze, metadata.subject || '', '')) {
      const bodyMirror = await mirrorEmailBodyToStorage(
        userId, msgId, emailBodyText, metadata.subject || 'מסמך מס',
      );
      await persistGmailExpenseRecord(userId, {
        description: (metadata.subject || 'מסמך מס').slice(0, 240),
        senderEmail: metadata.senderEmail || '',
        amount: 0,
        vat: 0,
        totalAmount: 0,
        currency: 'ILS',
        date: invoiceDate,
        category: TAX_ARCHIVE_CATEGORY,
        aiStatus: TAX_ARCHIVE_AI_STATUS,
        invoiceNumber: null,
        supplierTaxId: null,
        contentRaw: textToAnalyze.slice(0, 100000),
        gmailMessageId: msgId,
        gmailThreadId,
        emailSubject,
        withholdingTax: null,
        transactionType: 'outgoing',
        storageUrl: bodyMirror.storageUrl,
        storagePath: bodyMirror.storagePath,
      }, rescanTarget);
      return;
    }

    const { data: extractedRaw, status: aiStatus } = textToAnalyze
      ? analyzeTextFast(textToAnalyze)
      : { data: {} as Partial<ExtractedInvoice>, status: 'PENDING_AI' };

    const extracted = applyPrimaryInvoiceFinancials(
      normalizeExtractedFinancials(extractedRaw),
      textToAnalyze,
    );

    let finalType: 'income' | 'expense';
    if (recordType !== 'expense') {
      finalType = recordType;
    } else {
      const { canonicalClassifyRecord } = await import('@/lib/ai/classify-record');
      const ownerCtx = userNames.length > 0 ? { userNames, ownerTaxId } : undefined;
      // Use triage intent as isIncome hint when AI extraction has no opinion
      const triageIsIncome =
        triageHint?.intent === 'income' ? true :
        triageHint?.intent === 'expense' ? false :
        extracted.isIncome;
      finalType = await canonicalClassifyRecord({
        senderEmail: metadata.senderEmail,
        senderName: extracted.senderName,
        senderTaxId: extracted.senderTaxId,
        isIncome: triageIsIncome,
        rawText: textToAnalyze,
        knownIncomeEmails,
        knownExpenseEmails,
        ctx: ownerCtx,
        userId,
      });
    }

    const domainCategory = getDomainCategory(metadata.senderEmail || '');
    const transactionTitle = buildTransactionTitleFromEmail(
      senderName,
      metadata.subject || '',
      extracted.description,
    );

    const bodyMirror = await mirrorEmailBodyToStorage(
      userId, msgId, emailBodyText, metadata.subject || '',
    );
    if (finalType === 'expense') {
      await persistGmailExpenseRecord(userId, {
        description: transactionTitle,
        senderEmail: metadata.senderEmail || '',
        amount: extracted.amount || 0,
        vat: extracted.vat || 0,
        totalAmount: extracted.totalAmount || 0,
        currency: extracted.currency || 'ILS',
        date: extracted.date ? new Date(extracted.date) : invoiceDate,
        category: extracted.category || domainCategory || null,
        aiStatus,
        invoiceNumber: extracted.invoiceNumber || null,
        supplierTaxId: extracted.senderTaxId || null,
        contentRaw: textToAnalyze || metadata.subject,
        gmailMessageId: msgId,
        gmailThreadId,
        emailSubject,
        summary: extracted.description || null,
        withholdingTax:
          extracted.withholdingTax ||
          extractFromText(emailBodyText).withholdingTax ||
          null,
        transactionType: 'outgoing',
        storageUrl: bodyMirror.storageUrl,
        storagePath: bodyMirror.storagePath,
        needsReview: !bodyMirror.storageUrl,
        reviewMeta: !bodyMirror.storageUrl ? { warnings: ['Failed to mirror email body to Firebase Storage'] } : undefined,
      }, rescanTarget);
    } else {
      await persistGmailInvoiceRecord(userId, {
        gmailMessageId: msgId,
        gmailThreadId,
        emailSubject,
        senderEmail: metadata.senderEmail,
        senderName: extracted.senderName || senderName,
        amount: extracted.amount || 0,
        vat: extracted.vat || 0,
        totalAmount: extracted.totalAmount || 0,
        currency: extracted.currency || 'ILS',
        withholdingTax:
          extracted.withholdingTax ||
          extractFromText(emailBodyText).withholdingTax ||
          null,
        date: extracted.date ? new Date(extracted.date) : invoiceDate,
        period,
        category: extracted.category || domainCategory || null,
        aiStatus,
        invoiceNumber: extracted.invoiceNumber || null,
        senderTaxId: extracted.senderTaxId || null,
        contentRaw: textToAnalyze || metadata.subject,
        summary: extracted.description || null,
        transactionType: 'incoming',
        storageUrl: bodyMirror.storageUrl,
        storagePath: bodyMirror.storagePath,
        needsReview: !bodyMirror.storageUrl,
        reviewMeta: !bodyMirror.storageUrl ? { warnings: ['Failed to mirror email body to Firebase Storage'] } : undefined,
      }, rescanTarget);
      void maybeNotifyThreshold(userId);
    }
    return;
  }

  // --- Multi-file grouping logic ---
  const withholdingDocs: typeof scannableAttachments = [];
  const invoiceDocs: typeof scannableAttachments = [];
  const supportingDocs: typeof scannableAttachments = [];
  const taxArchiveDocs: typeof scannableAttachments = [];

  for (const attachment of scannableAttachments) {
    const role = classifyGmailAttachmentRole({
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      subject: metadata.subject || '',
    });
    if (role === 'withholding_tax') {
      withholdingDocs.push(attachment);
    } else if (role === 'supporting_report') {
      supportingDocs.push(attachment);
    } else if (role === 'tax_archive') {
      taxArchiveDocs.push(attachment);
    } else {
      invoiceDocs.push(attachment);
    }
  }

  const primaryDocs =
    invoiceDocs.length > 0
      ? invoiceDocs
      : scannableAttachments.filter((attachment) => !supportingDocs.includes(attachment));

  let mergedRawText = '';
  let supportingArchiveMerged = '';
  let paymentReceiptMerged = '';
  let taxArchiveMerged = '';
  let mergedExtracted: ExtractedInvoice | null = null;
  let mergedAiStatus = 'PENDING_AI';
  let invoiceDriveResult: { id: string; webViewLink: string } | null = null;
  let taxDriveResult: { id: string; webViewLink: string } | null = null;
  // Firebase Storage mirror for primary invoice attachment
  let primaryStorageUrl: string | null = null;
  let primaryStoragePath: string | null = null;
  const relatedFilesByAttachment = new Map<string, RelatedFile>();

  const retainAttachment = async (
    attachment: (typeof scannableAttachments)[number],
    buffer: Buffer,
    role: RelatedFileRole,
  ) => {
    const retained = relatedFilesByAttachment.get(attachment.id);
    if (retained) return retained;
    const mirror = await mirrorAttachmentToStorage(userId, msgId, attachment, buffer);
    const file = makeRelatedFile({
      buffer,
      fileName: safeGmailDriveFileName(msgId, attachment),
      mimeType: attachment.mimeType || 'application/octet-stream',
      role,
      source: 'gmail',
      storagePath: mirror.storagePath,
      storageUrl: mirror.storageUrl,
      gmailMessageId: msgId,
      gmailThreadId,
      gmailAttachmentId: attachment.id,
      isPrimary: relatedFilesByAttachment.size === 0 && role === 'tax_document',
    });
    relatedFilesByAttachment.set(attachment.id, file);
    return file;
  };

  for (const attachment of primaryDocs) {
    let buffer: Buffer;
    try {
      buffer = await getAttachment(gmail, msgId, attachment.id);
    } catch {
      continue;
    }

    const prepared = await preprocessDocumentForAnalysis({
      buffer,
      mimeType: attachment.mimeType,
      filename: attachment.filename,
    });

    const rawText = prepared.rawText;

    const role = classifyGmailAttachmentRole({
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      rawText,
      subject: metadata.subject || '',
    });

    const canonicalRole: RelatedFileRole = role === 'withholding_tax'
      ? 'withholding_certificate'
      : role === 'payment_receipt'
        ? 'payment_receipt'
        : role === 'supporting_report' || role === 'tax_archive'
          ? 'supporting'
          : /receipt|קבלה|payment/i.test(`${attachment.filename} ${rawText}`)
            ? 'payment_receipt'
            : 'tax_document';
    const retained = await retainAttachment(attachment, buffer, canonicalRole);
    if (!primaryStorageUrl && retained.storageUrl) {
      primaryStorageUrl = retained.storageUrl;
      primaryStoragePath = retained.storagePath;
    }

    if (role === 'withholding_tax') {
      withholdingDocs.push(attachment);
      continue;
    }

    if (role === 'payment_receipt') {
      paymentReceiptMerged += (paymentReceiptMerged ? '\n\n' : '') + rawText;
      continue;
    }

    if (role === 'tax_archive') {
      taxArchiveMerged += (taxArchiveMerged ? '\n\n' : '') + rawText;
      if (drive && !taxDriveResult) {
        try {
          const invoiceDate = new Date(metadata.date);
          const folderId = await getMonthlyFolderId(drive, rootFolderId, invoiceDate);
          const fileName = safeGmailDriveFileName(msgId, attachment);
          taxDriveResult = await uploadFileToDrive(
            drive,
            fileName,
            buffer,
            attachment.mimeType || 'application/octet-stream',
            folderId,
          );
        } catch {
          /* Drive optional */
        }
      }
      continue;
    }

    if (role === 'supporting_report') {
      supportingArchiveMerged += (supportingArchiveMerged ? '\n\n' : '') + rawText;
      continue;
    }

    mergedRawText += (mergedRawText ? '\n\n' : '') + rawText;

    if (drive && !invoiceDriveResult) {
      try {
        const invoiceDate = new Date(metadata.date);
        const folderId = await getMonthlyFolderId(drive, rootFolderId, invoiceDate);
        const fileName = safeGmailDriveFileName(msgId, attachment);
        invoiceDriveResult = await uploadFileToDrive(
          drive,
          fileName,
          buffer,
          attachment.mimeType || 'application/pdf',
          folderId,
        );
      } catch {
        /* Drive optional */
      }
    }

  }

  for (const attachment of [...supportingDocs, ...taxArchiveDocs]) {
    let buffer: Buffer;
    try {
      buffer = await getAttachment(gmail, msgId, attachment.id);
    } catch {
      continue;
    }
    const prepared = await preprocessDocumentForAnalysis({
      buffer,
      mimeType: attachment.mimeType,
      filename: attachment.filename,
    });
    const rawText = prepared.rawText;
    const role = classifyGmailAttachmentRole({
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      rawText,
      subject: metadata.subject || '',
    });
    await retainAttachment(
      attachment,
      buffer,
      role === 'withholding_tax' ? 'withholding_certificate' : 'supporting',
    );
    if (role === 'withholding_tax') {
      withholdingDocs.push(attachment);
    } else if (role === 'tax_archive') {
      taxArchiveMerged += (taxArchiveMerged ? '\n\n' : '') + rawText;
    } else {
      supportingArchiveMerged += (supportingArchiveMerged ? '\n\n' : '') + rawText;
    }
  }

  const primaryDrive = invoiceDriveResult ?? taxDriveResult;

  if (!mergedRawText && !taxArchiveMerged.trim() && withholdingDocs.length === 0 && !emailBodyText.trim()) {
    return;
  }

  const withholdingFromBody = extractFromText(emailBodyText).withholdingTax || 0;
  const paymentReceiptData = extractFromText(paymentReceiptMerged);
  const withholdingFromReceipt = paymentReceiptData.withholdingTax || 0;
  const netPaymentFromReceipt = extractNetPaymentFromText(paymentReceiptMerged);

  // Extract withholding tax amount from withholding docs
  let withholdingTaxFromDocs = 0;
  for (const wDoc of withholdingDocs) {
    try {
      const wBuffer = await getAttachment(gmail, msgId, wDoc.id);
      const prepared = await preprocessDocumentForAnalysis({
        buffer: wBuffer,
        mimeType: wDoc.mimeType,
        filename: wDoc.filename,
      });
      const wText = prepared.rawText;
      await retainAttachment(wDoc, wBuffer, 'withholding_certificate');
      const { data: wData } = analyzeTextFast(wText);
      if (wData.withholdingTax && wData.withholdingTax > 0) {
        withholdingTaxFromDocs += wData.withholdingTax;
      } else {
        // Try to extract any amount from the withholding doc
        const amountMatch = wText.match(/(?:ניכוי|סכום|total)[^\d]*([\d,]+\.?\d*)/i);
        if (amountMatch) {
          const val = parseFloat(amountMatch[1].replace(/,/g, ''));
          if (val > 0 && val < 100000) withholdingTaxFromDocs += val;
        }
      }
    } catch {
      // ignore
    }
  }

  const taxSection = taxArchiveMerged.trim()
    ? `\n\n--- מסמכי מס (ארכיון) ---\n${taxArchiveMerged.slice(0, 40000)}`
    : '';
  const supportingSection = supportingArchiveMerged.trim()
    ? `\n\n--- דוחות תומכים (לא מקור לסכום הסופי) ---\n${supportingArchiveMerged.slice(0, 40000)}`
    : '';
  const paymentReceiptSection = paymentReceiptMerged.trim()
    ? `\n\n--- קבלה / אישור תשלום (מקור לניכוי ולסכום נטו בלבד) ---\n${paymentReceiptMerged.slice(0, 40000)}`
    : '';

  const combinedForAi = [
    mergedRawText,
    taxSection,
    emailBodyText
      ? `\n\n--- גוף ההודעה ---\n${emailBodyText.slice(0, 20000)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  const contentForPersist = [combinedForAi, paymentReceiptSection, supportingSection].filter(Boolean).join('\n');

  if (
    !mergedRawText.trim() &&
    taxArchiveMerged.trim() &&
    withholdingDocs.length === 0 &&
    withholdingFromBody === 0
  ) {
    const taxContent = [taxArchiveMerged, emailBodyText.trim() ? `--- גוף ההודעה ---\n${emailBodyText.slice(0, 20000)}` : '']
      .filter(Boolean)
      .join('\n\n');
    await persistGmailExpenseRecord(userId, {
      description: (metadata.subject || TAX_ARCHIVE_CATEGORY).slice(0, 240),
      senderEmail: metadata.senderEmail || '',
      amount: 0,
      vat: 0,
      totalAmount: 0,
      currency: 'ILS',
      date: new Date(metadata.date),
      category: TAX_ARCHIVE_CATEGORY,
      aiStatus: TAX_ARCHIVE_AI_STATUS,
      invoiceNumber: null,
      supplierTaxId: null,
      contentRaw: taxContent.slice(0, 100000),
      driveFileId: primaryDrive?.id,
      imageUrl: primaryDrive?.webViewLink,
      gmailMessageId: msgId,
      gmailThreadId,
      emailSubject,
      withholdingTax: null,
      needsReview: !primaryDrive?.id,
      reviewMeta: !primaryDrive?.id ? { warnings: ['Failed to upload document to Drive/Storage'] } : undefined,
    }, rescanTarget);
    return;
  }

  // Analyze merged attachment text + email body (e.g. Wolt withholding in HTML body)
  if (combinedForAi.trim()) {
    const senderContext = [metadata.senderName, metadata.senderEmail].filter(Boolean).join(' ');
    const result = await analyzeDocument(combinedForAi, undefined, userNames?.[0], {
      emailSubject: emailSubject || undefined,
      senderContext: senderContext || undefined,
    });
    if (result.extracted) {
      const parsed = ExtractedInvoiceSchema.safeParse(result.extracted);
      if (parsed.success) {
        mergedExtracted = parsed.data as ExtractedInvoice;
      } else {
        console.warn(`AI/Regex extraction failed validation for message ${msgId}:`, parsed.error.format());
        // Fallback to minimal data if possible, or leave as null for manual review
        mergedExtracted = result.extracted as ExtractedInvoice;
      }
    }
    mergedAiStatus = result.aiStatus;
  }

  if (
    !mergedExtracted &&
    withholdingTaxFromDocs === 0 &&
    withholdingFromBody === 0 &&
    !taxArchiveMerged.trim()
  ) {
    return;
  }

  const extractedRaw = mergedExtracted || ({} as ExtractedInvoice);

  const finalWithholdingTax =
    (extractedRaw.withholdingTax || 0) > 0
      ? extractedRaw.withholdingTax
      : withholdingFromReceipt > 0
        ? withholdingFromReceipt
        : withholdingFromBody > 0
          ? withholdingFromBody
          : withholdingTaxFromDocs > 0
            ? withholdingTaxFromDocs
            : null;

  const extracted = applyPrimaryInvoiceFinancials(normalizeExtractedFinancials({
    ...extractedRaw,
    withholdingTax: finalWithholdingTax ?? extractedRaw.withholdingTax,
  }), mergedRawText);

  if (
    netPaymentFromReceipt != null &&
    extracted.totalAmount != null &&
    finalWithholdingTax != null &&
    Math.abs(extracted.totalAmount - finalWithholdingTax - netPaymentFromReceipt) > 0.05
  ) {
    mergedAiStatus = 'FLAGGED';
  }

  const textForClassify = [mergedRawText, emailBodyText].filter(Boolean).join('\n\n');

  // Bug 3 + Bug 5 fix: use canonical classifier with deterministic issuer check.
  // isIncome=undefined from GPT now falls through to text heuristic (no forced false).
  // triageHint intent is used as an additional signal when AI extraction has no opinion.
  let finalType: 'income' | 'expense';
  if (recordType !== 'expense') {
    finalType = recordType;
  } else {
    const { canonicalClassifyRecord } = await import('@/lib/ai/classify-record');
    const ownerCtx = userNames.length > 0
      ? { userNames, ownerTaxId }
      : undefined;
    const triageIsIncome =
      triageHint?.intent === 'income' ? true :
      triageHint?.intent === 'expense' ? false :
      mergedExtracted?.isIncome;
    finalType = await canonicalClassifyRecord({
      senderEmail: metadata.senderEmail,
      senderName: mergedExtracted?.senderName,
      senderTaxId: mergedExtracted?.senderTaxId,
      isIncome: triageIsIncome,
      rawText: textForClassify,
      knownIncomeEmails,
      knownExpenseEmails,
      ctx: ownerCtx,
      userId,
    });
  }

  const autoRepair = await attemptAutoRepairExtractedRecord({
    kind: finalType === 'expense' ? 'expense' : 'invoice',
    extracted,
    contentRaw: combinedForAi.trim() || mergedRawText || metadata.subject,
    recordHints: {
      title: extracted.senderName || senderName,
      senderEmail: metadata.senderEmail || null,
      recordDate: extracted.date || new Date(metadata.date).toISOString(),
    },
    provenance: [
      'Gmail import',
      ...(primaryDrive?.id ? ['קובץ מצורף נשמר בדרייב'] : []),
    ],
  });
  const repairedExtracted = autoRepair.extracted;
  if (autoRepair.autoApplied) {
    mergedAiStatus = 'PROCESSED';
  }

  const gmailValidation = await new InvoiceValidationService().validate({
    userId,
    kind: finalType === 'expense' ? 'expense' : 'invoice',
    invoice: buildNormalizedImportCandidate(
      finalType === 'expense' ? 'expense' : 'invoice',
      repairedExtracted,
    ),
  });
  if (gmailValidation.validation.status !== 'approved') {
    mergedAiStatus = 'FLAGGED';
  }

  const invoiceDate = repairedExtracted.date ? new Date(repairedExtracted.date) : new Date(metadata.date);
  const period = invoiceDate.toISOString().slice(0, 7);

  const domainCategory = getDomainCategory(metadata.senderEmail || '');
  const relatedFiles = ensureOnePrimary(Array.from(relatedFilesByAttachment.values()));
  const primaryRelatedFile = relatedFiles.find((file) => file.isPrimary);
  if (primaryRelatedFile) {
    primaryStorageUrl = primaryRelatedFile.storageUrl;
    primaryStoragePath = primaryRelatedFile.storagePath;
  }
  const transactionTitle = buildTransactionTitleFromEmail(
    senderName,
    metadata.subject || '',
    repairedExtracted.description,
  );

  if (finalType === 'expense') {
    await persistGmailExpenseRecord(userId, {
      description: transactionTitle,
      senderEmail: metadata.senderEmail || '',
      amount: repairedExtracted.amount || 0,
      vat: repairedExtracted.vat || 0,
      totalAmount: repairedExtracted.totalAmount || 0,
      currency: repairedExtracted.currency || 'ILS',
      date: invoiceDate,
      category: repairedExtracted.category || domainCategory || null,
      aiStatus: mergedAiStatus,
      invoiceNumber: repairedExtracted.invoiceNumber || null,
      supplierTaxId: repairedExtracted.senderTaxId || null,
      contentRaw: contentForPersist.trim() || mergedRawText || metadata.subject,
      driveFileId: primaryDrive?.id,
      imageUrl: primaryDrive?.webViewLink,
      gmailMessageId: msgId,
      gmailThreadId,
      emailSubject,
      summary: repairedExtracted.description || null,
      withholdingTax: finalWithholdingTax,
      transactionType: 'outgoing',
      storageUrl: primaryStorageUrl,
      storagePath: primaryStoragePath,
      needsReview: !primaryStorageUrl,
      reviewMeta: !primaryStorageUrl ? { warnings: ['Failed to mirror primary attachment to Firebase Storage'] } : undefined,
      allocationNumber: (repairedExtracted as any).allocationNumber ?? null,
      relatedFiles,
    }, rescanTarget);
  } else {
    await persistGmailInvoiceRecord(userId, {
      gmailMessageId: msgId,
      gmailThreadId,
      emailSubject,
      senderEmail: metadata.senderEmail,
      senderName: repairedExtracted.senderName || senderName,
      amount: repairedExtracted.amount || 0,
      vat: repairedExtracted.vat || 0,
      totalAmount: repairedExtracted.totalAmount || 0,
      currency: repairedExtracted.currency || 'ILS',
      withholdingTax: finalWithholdingTax,
      date: invoiceDate,
      period,
      category: repairedExtracted.category || domainCategory || null,
      aiStatus: mergedAiStatus,
      invoiceNumber: repairedExtracted.invoiceNumber || null,
      senderTaxId: repairedExtracted.senderTaxId || null,
      contentRaw: contentForPersist.trim() || mergedRawText || metadata.subject,
      driveFileId: primaryDrive?.id,
      driveFileUrl: primaryDrive?.webViewLink,
      summary: repairedExtracted.description || null,
      transactionType: 'incoming',
      storageUrl: primaryStorageUrl,
      storagePath: primaryStoragePath,
      needsReview: !primaryStorageUrl,
      reviewMeta: !primaryStorageUrl ? { warnings: ['Failed to mirror primary attachment to Firebase Storage'] } : undefined,
      allocationNumber: (repairedExtracted as any).allocationNumber ?? null,
      relatedFiles,
    }, rescanTarget);
    // Fire-and-forget threshold check — never block the import on notification errors
    void maybeNotifyThreshold(userId);
  }
}

/**
 * Rescan a single Gmail message and update an existing invoice or expense record.
 * Runs the full AI extraction + validation + normalization pipeline and writes
 * the result into the existing record (no new record is created).
 *
 * @returns The updated record fetched from the DB, or null if the message
 *          produced no usable extraction result.
 */
export async function rescanGmailMessage(
  accessToken: string | undefined,
  msgId: string,
  userId: string,
  existingRecordType: 'invoice' | 'expense',
  existingRecordId: string,
) {
  const gmail = accessToken 
    ? getGmailClient(accessToken)
    : await getGmailClientForUser(userId);

  const { knownIncomeEmails, knownExpenseEmails, userNames, ownerTaxId, accountantEmail } =
    await loadInvoiceImportContext(userId);

  const recordKind: 'income' | 'expense' =
    existingRecordType === 'invoice' ? 'income' : 'expense';

  await processMessage(
    gmail,
    msgId,
    accessToken || '',
    userId,
    recordKind,
    knownIncomeEmails,
    knownExpenseEmails,
    userNames,
    ownerTaxId,
    undefined,
    accountantEmail,
    null,
    { id: existingRecordId, type: existingRecordType },
  );
}

export const importInvoicesFromGmail = async (
  accessToken: string | undefined,
  userId: string,
  startDate: Date,
  endDate: Date,
  senders?: SenderConfig[],
  selectedMessageIds?: string[],
  /** Optional triage results from the scan phase keyed by messageId */
  triageHints?: Map<string, EmailTriageResult>,
) => {
  const gmail = accessToken 
    ? getGmailClient(accessToken)
    : await getGmailClientForUser(userId);

  const existingKeys = await getExistingGmailAttachmentKeys(userId);

  const { knownIncomeEmails, knownExpenseEmails, userNames, ownerTaxId, accountantEmail } =
    await loadInvoiceImportContext(userId);
  const inboxScope = gmailInvoiceScanScopeSuffix(accountantEmail);

  const results = { total: 0, processed: 0, errors: 0 };

  // If specific message IDs provided, import only those
  if (selectedMessageIds && selectedMessageIds.length > 0) {
    for (const msgId of selectedMessageIds) {
      results.total++;
      if (existingKeys.has(`gmail:${msgId}`)) continue;
      try {
        await processMessage(
          gmail, msgId, accessToken, userId,
          'expense', knownIncomeEmails, knownExpenseEmails, userNames, ownerTaxId,
          undefined, accountantEmail,
          triageHints?.get(msgId),
        );
        existingKeys.add(`gmail:${msgId}`);
        results.processed++;
      } catch (error) {
        if (isGmailUnauthorizedError(error)) throw error;
        console.error(`Error processing message ${msgId}:`, error);
        results.errors++;
      }
    }
    return results;
  }

  const dateFilter = `after:${formatDateForGmail(startDate)} before:${formatDateForGmail(endDate)}`;

  if (senders && senders.length > 0) {
    for (const sender of senders) {
      try {
        const query = `${dateFilter} ${sender.query} has:attachment ${GMAIL_SCANNABLE_ATTACHMENT_QUERY}${inboxScope}`;
        const messages = await listMessages(gmail, query, GMAIL_LIST_PAGE_SIZE);

        for (const msg of messages) {
          results.total++;
          if (existingKeys.has(`gmail:${msg.id}`)) continue;
          try {
            await processMessage(
              gmail, msg.id, accessToken, userId,
              sender.type, knownIncomeEmails, knownExpenseEmails, userNames, ownerTaxId,
              sender.name, accountantEmail,
              triageHints?.get(msg.id),
            );
            existingKeys.add(`gmail:${msg.id}`);
            results.processed++;
          } catch (error) {
            if (isGmailUnauthorizedError(error)) throw error;
            console.error(`Error processing message ${msg.id}:`, error);
            results.errors++;
          }
        }
      } catch (error) {
        if (isGmailUnauthorizedError(error)) throw error;
        console.error(`Error querying sender ${sender.name}:`, error);
        results.errors++;
      }
    }
  } else {
    let messages = await listMessagesMergedBatches(
      gmail,
      buildAllGmailDiscoveryQueries(dateFilter, inboxScope),
      GMAIL_LIST_PAGE_SIZE,
    );
    if (messages.length === 0) {
      try {
        messages = await listMessages(
          gmail,
          buildGmailFallbackScanQuery(dateFilter, inboxScope),
          GMAIL_LIST_PAGE_SIZE,
        );
      } catch (error) {
        if (isGmailUnauthorizedError(error)) throw error;
        console.error('Gmail fallback import query failed:', error);
        messages = [];
      }
    }

    const uniqueById = [...new Map(messages.map((m) => [m.id, m])).values()];

    for (const msg of uniqueById) {
      results.total++;
      if (existingKeys.has(`gmail:${msg.id}`)) continue;
      try {
        await processMessage(
          gmail, msg.id, accessToken, userId,
          'expense', knownIncomeEmails, knownExpenseEmails, userNames, ownerTaxId,
          undefined, accountantEmail,
          triageHints?.get(msg.id),
        );
        existingKeys.add(`gmail:${msg.id}`);
        results.processed++;
      } catch (error) {
        if (isGmailUnauthorizedError(error)) throw error;
        console.error(`Error processing message ${msg.id}:`, error);
        results.errors++;
      }
    }
  }

  return results;
};

/**
 * Newer import flow that pushes Gmail attachments into the Document Processing Feed
 * by creating ScanJobs and initiating the standard pipeline orchestrator.
 */
export type GmailImportResult = {
  total: number;
  processed: number;
  errors: number;
  scanJobIds: string[];
  status: 'ok' | 'partial' | 'error';
  warnings?: string[];
  retryable?: boolean;
  taxSessionId: string;
};

export const importMessagesToProcessingFeed = async (params: {
  userId: string;
  taxSessionId: string;
  selectedMessageIds: string[];
  triageHints?: Map<string, EmailTriageResult>;
  accessToken?: string;
  scheduleBackground: (fn: () => Promise<void>) => void;
  context: UploadRequestContext;
}): Promise<GmailImportResult> => {
  const { userId, taxSessionId, selectedMessageIds, triageHints, accessToken, scheduleBackground, context } = params;
  
  const gmail = accessToken 
    ? getGmailClient(accessToken)
    : await getGmailClientForUser(userId);

  const existingKeys = await getExistingGmailAttachmentKeys(userId);
  const results: GmailImportResult = { 
    total: 0, 
    processed: 0, 
    errors: 0, 
    scanJobIds: [],
    status: 'ok',
    warnings: [],
    retryable: true,
    taxSessionId
  };

  const orchestrator = createUploadScanOrchestrator({
    scheduleBackground: (fn) => scheduleBackground(async () => {
      await fn();
    }),
  });

  // Process messages in parallel batches to avoid overloading
  const importTasks = selectedMessageIds.map(async (msgId) => {
    results.total++;
    if (existingKeys.has(`gmail:${msgId}`)) {
      results.processed++; // Legacy: Entire message already imported
      return;
    }
    
    try {
      const details = await getMessageDetails(gmail, msgId);
      const triage = triageHints?.get(msgId);
      const metadata = extractInvoiceMetadata(details);
      
      // Find scannable attachments
      const attachments = details.payload?.parts?.filter((part: gmail_v1.Schema$MessagePart) =>
        part.filename && part.body?.attachmentId && isScannableInvoiceAttachmentMime(part.mimeType ?? '')
      ) || [];

      // Fallback for some Gmail structures where parts are nested
      if (attachments.length === 0 && details.payload?.body?.attachmentId && isScannableInvoiceAttachmentMime(details.payload.mimeType)) {
        attachments.push(details.payload as any);
      }

      if (attachments.length === 0) {
        results.warnings?.push(`No scannable attachments found for message ${msgId}`);
        results.processed++;
        return;
      }

      for (const attachment of attachments) {
        const attachKey = `gmail:${msgId}:${attachment.body!.attachmentId!}`;
        if (existingKeys.has(attachKey)) {
          results.processed++; // This specific attachment was already processed
          continue;
        }

        try {
          const buffer = await getAttachment(gmail, msgId, attachment.body!.attachmentId!);
          
          const job = await processGmailAttachmentAsScanJob({
            userId,
            taxSessionId,
            messageId: msgId,
            attachmentId: attachment.body!.attachmentId!,
            filename: attachment.filename || 'invoice.pdf',
            mimeType: attachment.mimeType || 'application/pdf',
            data: buffer,
            metadata: {
              gmailMessageId: msgId,
              gmailThreadId: (details as any).threadId || '',
              subject: metadata.subject || '',
              from: metadata.senderEmail || '',
              triageHint: triage,
            },
            context: {
              userId,
              userName: context.userName,
              accessToken,
            },
            orchestrator,
          });

          if (job.scanJobId) {
            results.scanJobIds.push(job.scanJobId);
          }
        } catch (attachErr) {
          console.error(`[gmail-feed-import] Failed to process attachment ${attachment.filename} in message ${msgId}:`, attachErr);
          results.errors++;
        }
      }
      results.processed++;
    } catch (err) {
      console.error(`[gmail-feed-import] Failed to import Gmail message ${msgId}:`, err);
      results.errors++;
    }
  });

  await Promise.all(importTasks);

  if (results.errors > 0) {
    results.status = results.processed > 0 ? 'partial' : 'error';
  } else {
    results.status = 'ok';
  }

  // Clean up warnings if empty
  if (results.warnings?.length === 0) {
    delete results.warnings;
  }

  return results;
};
