/**
 * Gmail search strings for invoice / receipt / tax document discovery.
 * Batches keep each `q` under Gmail’s practical limits; callers merge & dedupe IDs.
 */

/** Attachments we can preprocess (PDF + common receipt images). */
export const GMAIL_SCANNABLE_ATTACHMENT_QUERY =
  '(filename:pdf OR filename:jpg OR filename:jpeg OR filename:png OR filename:webp OR filename:gif OR filename:heic OR filename:heif)';

/**
 * Per-batch OR terms. Multi-word phrases use quotes. Mix Hebrew + English across batches.
 */
export const GMAIL_INVOICE_KEYWORD_BATCHES: readonly (readonly string[])[] = [
  // Hebrew — transactional
  [
    'חשבונית',
    'קבלה',
    '"חשבונית מס"',
    '"חשבונית עסקה"',
    '"חשבונית זכות"',
    'אסמכתא',
    '"דרישת תשלום"',
    '"חשבון לתשלום"',
    'תשלום',
    'חיוב',
    '"אישור תשלום"',
    'רכישה',
    'הזמנה',
    '"הזמנת רכש"',
    '"אישור הזמנה"',
    'תקבול',
    'זיכוי',
    '"הודעת חיוב"',
  ],
  // English — transactional
  [
    'invoice',
    'receipt',
    '"tax invoice"',
    'billing',
    'bill',
    'statement',
    '"payment confirmation"',
    '"payment receipt"',
    '"order confirmation"',
    '"order receipt"',
    '"purchase order"',
    '"credit note"',
    '"debit note"',
    '"pro forma"',
    'payment',
    'paid',
    'purchase',
    'transaction',
    'e-invoice',
    'einvoice',
  ],
  // Hebrew + English — tax / compliance / withholding
  [
    '"דוח מעמ"',
    '"תצהיר מעמ"',
    '"דוח ניכויים"',
    '"ניכוי מס במקור"',
    '"אישור ניכוי מס"',
    '"מס הכנסה"',
    '"דוח שנתי"',
    '"סיכום מס"',
    '"vat report"',
    '"vat return"',
    'withholding',
    '"withholding tax"',
    '"tax summary"',
    '"annual tax"',
    '"form 106"',
    '"טופס 106"',
  ],
];

export function buildGmailBroadScanQueries(dateFilter: string, inboxScope: string): string[] {
  return GMAIL_INVOICE_KEYWORD_BATCHES.map(
    (terms) =>
      `${dateFilter} (${terms.join(' OR ')}) has:attachment ${GMAIL_SCANNABLE_ATTACHMENT_QUERY}${inboxScope}`,
  );
}

/** Short single query when batched search fails (size / syntax). */
export function buildGmailFallbackScanQuery(dateFilter: string, inboxScope: string): string {
  return `${dateFilter} (חשבונית OR קבלה OR invoice OR receipt OR billing OR "דוח מעמ" OR "tax invoice") has:attachment ${GMAIL_SCANNABLE_ATTACHMENT_QUERY}${inboxScope}`;
}

/** Pipe-style `a | b` query (extra pass — complements OR batches for edge matches). */
export function buildGmailDefaultImportPipeQuery(dateFilter: string, inboxScope: string): string {
  return `${dateFilter} (invoice | receipt | billing | bill | payment | purchase | חשבונית | קבלה | חיוב | תשלום | אסמכתא | רכישה | הזמנה | "חשבונית מס" | "חשבונית זכות" | "דוח מעמ" | "תצהיר מעמ" | "דוח ניכויים" | "ניכוי מס" | "tax invoice" | "payment receipt" | "vat report" | withholding | statement) has:attachment ${GMAIL_SCANNABLE_ATTACHMENT_QUERY}${inboxScope}`;
}

import { buildUtilityBillDiscoveryQueries } from './utility-bills';

/** OR batches plus pipe-style pass (maximizes recall vs a single long query). */
export function buildAllGmailDiscoveryQueries(dateFilter: string, inboxScope: string): string[] {
  return [
    ...buildGmailBroadScanQueries(dateFilter, inboxScope), 
    buildGmailDefaultImportPipeQuery(dateFilter, inboxScope),
    ...buildUtilityBillDiscoveryQueries(dateFilter, inboxScope)
  ];
}

import type { ExpectedDocumentRule } from '@/lib/expected-documents';

export function buildSearchQueryForRule(rule: ExpectedDocumentRule, start: Date, endExclusive: Date): string | null {
  const dateFilter = `after:${Math.floor(start.getTime() / 1000)} before:${Math.floor(endExclusive.getTime() / 1000)}`;
  const terms: string[] = [];

  if (rule.matchers?.senderEmails?.length) {
    terms.push(...rule.matchers.senderEmails.map(email => `from:${email}`));
  }
  if (rule.matchers?.senderNames?.length) {
    terms.push(...rule.matchers.senderNames.map(name => `from:"${name}"`));
  }
  if (rule.matchers?.keywords?.length) {
    terms.push(...rule.matchers.keywords.map(kw => `"${kw}"`));
  }

  if (terms.length === 0) return null;

  return `${dateFilter} (${terms.join(' OR ')}) has:attachment ${GMAIL_SCANNABLE_ATTACHMENT_QUERY}`;
}
