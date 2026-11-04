/**
 * Canonical record classification (income vs expense) — Bug 5 fix.
 *
 * Replaces the two separate classification paths that existed before:
 *  - gmail/import.ts used classifyRecord() (email + text heuristic)
 *  - upload/route.ts used resolveUploadRecordKind() (issuer name/taxId matching)
 *
 * Priority order (highest confidence first):
 *  0a. knownIncomeEmails — user-curated (Gmail) → income
 *  0b. knownExpenseEmails — user-curated (Gmail) → expense
 *  1. לכבוד / To / לקוח — owner's name there → expense (buyer; before learned so supplier heuristics do not win)
 *  2. RegularSender DB — learned senders
 *  3. Issuer tax ID matches owner's → income
 *  4. Issuer name-only match (skipped when expenseUiSelected)
 *  5. AI isIncome flag — only when explicit true/false (not undefined)
 *  6. Text heuristic — owner in issuer block (skipped when expenseUiSelected)
 */

import {
  issuerNameMatchesOwnerOnly,
  issuerTaxIdMatchesOwner,
  namesLikelyMatch,
  ownerNamedInLichvodSection,
} from './upload-classification';
import type { UploadAnalysisContext } from './upload-classification';

export type RecordKind = 'income' | 'expense';

export interface CanonicalClassifyInput {
  /** Sender email address (may contain display name) */
  senderEmail?: string;
  /** Counterparty name extracted from document (backward compat; prefer issuerName) */
  senderName?: string;
  /** Tax ID extracted from document */
  senderTaxId?: string;
  /** AI-extracted explicit issuer name (more reliable than senderName) */
  issuerName?: string;
  /** AI-extracted recipient name — customer under לכבוד / Bill To */
  recipientName?: string;
  /** Tax ID of the recipient/customer (if extracted) */
  recipientTaxId?: string;
  /** AI-extracted isIncome flag — undefined means GPT was unsure */
  isIncome?: boolean;
  /** Full extracted/OCR text of the document */
  rawText?: string;
  /** User-curated list of known income email addresses */
  knownIncomeEmails?: Set<string>;
  /** User-curated senders that should always be expenses */
  knownExpenseEmails?: Set<string>;
  /** Business owner context (names + taxId) */
  ctx?: UploadAnalysisContext;
  /** userId — if provided, RegularSender table is consulted (priority 0) */
  userId?: string;
  /**
   * User chose "הוצאה" in upload UI — do not treat name-only senderName≈owner as income
   * (OCR/AI often puts the לכבוד name in senderName). Tax-ID match still means income.
   */
  expenseUiSelected?: boolean;
}

function cleanEmail(raw: string): string {
  const m = raw.toLowerCase().match(/<([^>]+)>/);
  return m ? m[1] : raw.toLowerCase();
}

/**
 * Text-based fallback: look for owner's name in the ISSUER section of the document.
 * The issuer section is assumed to be the first block before any "לכבוד" / "To:" line.
 */
function ownerAppearsAsIssuerInText(rawText: string, userNames: string[]): boolean {
  if (!rawText || userNames.length === 0) return false;
  const lines = rawText.split('\n');
  const toLineIdx = lines.findIndex((l) =>
    /^\s*(לכבוד|to\s*:|שם\s*הלקוח|client\s*name)/i.test(l),
  );
  const issuerLines = toLineIdx > 0
    ? lines.slice(0, toLineIdx)
    : lines.slice(0, Math.ceil(lines.length * 0.4));
  const issuerText = issuerLines.join(' ');
  return userNames.some(
    (name) => name.length > 2 && namesLikelyMatch(issuerText, name),
  );
}

/**
 * Single source-of-truth for income/expense classification.
 * All import paths (Gmail, manual upload) should call this function.
 *
 * This is an async function to allow DB lookup for learned senders (priority 0).
 * Falls back to sync logic when userId not provided.
 */
export async function canonicalClassifyRecord(input: CanonicalClassifyInput): Promise<RecordKind> {
  const {
    senderEmail = '',
    senderName = '',
    senderTaxId,
    issuerName,
    recipientName,
    isIncome,
    rawText = '',
    knownIncomeEmails,
    knownExpenseEmails,
    ctx,
    userId,
    expenseUiSelected = false,
  } = input;

  // 0a. User-curated known income senders (wins if same address were listed in both)
  if (knownIncomeEmails && senderEmail) {
    if (knownIncomeEmails.has(cleanEmail(senderEmail))) return 'income';
  }
  // 0b. User-curated known expense senders
  if (knownExpenseEmails && senderEmail) {
    if (knownExpenseEmails.has(cleanEmail(senderEmail))) return 'expense';
  }

  // 0.5a. AI-extracted recipientName matches owner → expense (document addressed to owner; they're the buyer)
  if (ctx && recipientName && ownerNamedInLichvodSection(recipientName, ctx.userNames)) {
    return 'expense';
  }
  // 0.5b. AI-extracted issuerName matches owner by tax ID → income (owner issued the document)
  if (ctx && issuerName && issuerTaxIdMatchesOwner(senderTaxId, ctx)) {
    return 'income';
  }
  // 0.5c. AI-extracted issuerName matches owner by name (skip when expense UI selected)
  if (ctx && issuerName && !expenseUiSelected && issuerNameMatchesOwnerOnly(issuerName, ctx)) {
    return 'income';
  }

  // 1. Owner named under לכבוד / To / לקוח — buyer; beats learned sender type for this document
  // Skip text scan if recipientName already gave us a definitive answer above.
  if (ctx && rawText && !recipientName && ownerNamedInLichvodSection(rawText, ctx.userNames)) {
    return 'expense';
  }

  // 2. RegularSender table (learned from history + accountant)
  if (userId && (senderName || senderEmail)) {
    try {
      const { getLearnedSenderKind } = await import('./sender-learning');
      const learned = await getLearnedSenderKind(userId, senderName, senderEmail);
      if (learned !== null) return learned;
    } catch { /* non-fatal */ }
  }

  // 3. Owner issued: tax ID on document matches owner's (strong)
  if (ctx && issuerTaxIdMatchesOwner(senderTaxId, ctx)) {
    return 'income';
  }

  // 4. Name-only "issuer" match — skip when user explicitly uploaded as הוצאה (AI often copies לכבוד)
  if (ctx && senderName && !expenseUiSelected) {
    if (issuerNameMatchesOwnerOnly(senderName, ctx)) return 'income';
  }

  // 5. AI explicit classification — only trust when not undefined (Bug 3 fix)
  if (isIncome === true) return 'income';
  if (isIncome === false) return 'expense';

  // 6. Text heuristic fallback — owner name in issuer block (skip for expense-UI: too many false positives)
  if (ctx && rawText && !expenseUiSelected) {
    if (ownerAppearsAsIssuerInText(rawText, ctx.userNames)) return 'income';
  }

  return 'expense';
}
