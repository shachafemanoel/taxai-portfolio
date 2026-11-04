import 'server-only';

import { getGmailClient, getGmailClientForUser, getMessageDetails } from '@/lib/gmail/client';
import { extractInvoiceMetadata, getAttachment } from '@/lib/gmail/parser';
import { isScannableInvoiceAttachmentMime } from '@/lib/gmail/attachment-mimes';
import { preprocessDocumentForAnalysis } from '@/lib/ai/document-preprocess';
import { extractFromText } from '@/lib/ai/text-parser';
import { analyzeDocument } from '@/lib/ai/processor';
import type { ExtractedInvoice } from '@/lib/ai/processor';

export type GmailSuggestionPayload = {
  invoiceNumber?: string | null;
  amount?: number | null;
  vat?: number | null;
  totalAmount?: number | null;
  taxId?: string | null;
  currency?: string | null;
};

export type GmailReviewFillResult = {
  ok: true;
  gmailMessageId: string;
  attachmentFileNames: string[];
  attachmentsScanned: number;
  mergedTextChars: number;
  extractionMethod: 'ai' | 'regex' | 'none';
  suggested: GmailSuggestionPayload;
};

function pickTaxId(ex: Partial<ExtractedInvoice>): string | null {
  const v = ex.senderTaxId?.trim();
  return v || null;
}

function toPayload(ex: Partial<ExtractedInvoice>): GmailSuggestionPayload {
  return {
    invoiceNumber: ex.invoiceNumber?.trim() || null,
    amount: ex.amount != null && ex.amount > 0 ? ex.amount : null,
    vat: ex.vat != null && ex.vat > 0 ? ex.vat : null,
    totalAmount: ex.totalAmount != null && ex.totalAmount > 0 ? ex.totalAmount : null,
    taxId: pickTaxId(ex),
    currency: ex.currency?.trim() || null,
  };
}

function mergePayloads(
  regex: Partial<ExtractedInvoice>,
  ai: Partial<ExtractedInvoice> | null,
): GmailSuggestionPayload {
  const r = toPayload(regex);
  const a = ai ? toPayload(ai) : {};
  return {
    invoiceNumber: a.invoiceNumber || r.invoiceNumber || null,
    amount: a.amount ?? r.amount ?? null,
    vat: a.vat ?? r.vat ?? null,
    totalAmount: a.totalAmount ?? r.totalAmount ?? null,
    taxId: a.taxId || r.taxId || null,
    currency: a.currency || r.currency || null,
  };
}

export type CurrentRecordSnapshot = {
  invoiceNumber: string | null;
  amount: number;
  vat: number;
  totalAmount: number;
  taxId: string | null;
};

export function computeGapFills(
  current: CurrentRecordSnapshot,
  suggested: GmailSuggestionPayload,
): Partial<GmailSuggestionPayload> {
  const fills: Partial<GmailSuggestionPayload> = {};
  if ((!current.invoiceNumber || !String(current.invoiceNumber).trim()) && suggested.invoiceNumber) {
    fills.invoiceNumber = suggested.invoiceNumber;
  }
  if ((current.totalAmount == null || current.totalAmount <= 0) && suggested.totalAmount) {
    fills.totalAmount = suggested.totalAmount;
  }
  if ((current.amount == null || current.amount <= 0) && suggested.amount) {
    fills.amount = suggested.amount;
  }
  if ((current.vat == null || current.vat <= 0) && suggested.vat) {
    fills.vat = suggested.vat;
  }
  if ((!current.taxId || !String(current.taxId).trim()) && suggested.taxId) {
    fills.taxId = suggested.taxId;
  }
  return fills;
}

/**
 * Scan every scannable attachment in a Gmail thread message plus subject/from,
 * then extract invoice fields (regex + AI) for review-queue gap filling.
 */
export async function extractSuggestionsFromGmailMessage(
  userId: string,
  accessToken: string | undefined,
  gmailMessageId: string,
): Promise<GmailReviewFillResult> {
  const gmail = accessToken 
    ? getGmailClient(accessToken)
    : await getGmailClientForUser(userId);

  const details = await getMessageDetails(gmail, gmailMessageId, 'full');
  const meta = extractInvoiceMetadata(details);

  let merged = '';
  const attachmentFileNames: string[] = [];

  for (const att of meta.attachments) {
    if (!isScannableInvoiceAttachmentMime(att.mimeType)) continue;
    try {
      const buf = await getAttachment(gmail, gmailMessageId, att.id);
      const prep = await preprocessDocumentForAnalysis({
        buffer: buf,
        mimeType: att.mimeType,
        filename: att.filename,
      });
      if (prep.rawText?.trim()) {
        merged += (merged ? '\n\n--- קובץ: ' + att.filename + ' ---\n' : '') + prep.rawText;
        attachmentFileNames.push(att.filename);
      }
    } catch {
      /* skip broken attachment */
    }
  }

  const headerBits = [meta.subject ? `נושא: ${meta.subject}` : '', meta.senderEmail ? `מאת: ${meta.senderEmail}` : '']
    .filter(Boolean)
    .join('\n');
  const fullText = [merged, headerBits].filter(Boolean).join('\n\n');

  const regexPartial = extractFromText(fullText);
  let aiExtracted: ExtractedInvoice | null = null;
  let docAiStatus: 'PROCESSED' | 'REGEX_PARSED' | 'MANUAL_REVIEW' | null = null;

  if (fullText.trim().length >= 40) {
    const { extracted, aiStatus } = await analyzeDocument(fullText, undefined, undefined);
    docAiStatus = aiStatus;
    if (extracted && (extracted.totalAmount > 0 || extracted.amount > 0)) {
      aiExtracted = extracted;
    }
  }

  const suggested = mergePayloads(regexPartial, aiExtracted);
  let extractionMethod: GmailReviewFillResult['extractionMethod'] = 'none';
  if (docAiStatus === 'PROCESSED') extractionMethod = 'ai';
  else if (docAiStatus === 'REGEX_PARSED') extractionMethod = 'regex';
  else if (suggested.totalAmount || suggested.invoiceNumber || suggested.taxId) extractionMethod = 'regex';

  return {
    ok: true,
    gmailMessageId,
    attachmentFileNames,
    attachmentsScanned: attachmentFileNames.length,
    mergedTextChars: fullText.length,
    extractionMethod,
    suggested,
  };
}
