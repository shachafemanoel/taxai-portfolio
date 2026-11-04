/**
 * Tax Document Agent
 * Scans Gmail + uploaded files for Israeli tax certificates:
 *  - אישור ניכוי מס במקור (Withholding Tax Certificate)
 *  - טופס 857 (Annual income summary from clients)
 *  - טופס 106 (Salary / pension summary)
 *  - Bituach Leumi (National Insurance) payment confirmations
 *  - VAT refund confirmations from the tax authority
 */

import { getGmailClient, getGmailClientForUser, listMessages, getMessageDetails } from '@/lib/gmail/client';
import { listInvoicesFirebase } from '@/lib/firebase/app-data';
import type { AgentMessage } from './types';

export interface TaxDocument {
  id: string;
  type: TaxDocumentType;
  source: 'gmail' | 'upload';
  gmailMessageId?: string;
  subjectLine?: string;
  senderName?: string;
  senderEmail?: string;
  date?: string;
  withholdingAmount?: number;   // ניכוי מס במקור — sum withheld
  grossAmount?: number;         // סכום ברוטו שממנו נוכה המס
  taxYear?: number;
  clientName?: string;          // השם שניכה את המס
  clientTaxId?: string;
  formNumber?: string;          // "857", "106", etc.
  rawSnippet: string;
  attachmentCount: number;
  processed: boolean;
}

export type TaxDocumentType =
  | 'withholding_certificate'   // אישור ניכוי מס במקור
  | 'form_857'                  // טופס 857
  | 'form_106'                  // טופס 106
  | 'bituach_leumi'             // ביטוח לאומי
  | 'vat_refund'                // זיכוי מע"מ
  | 'income_tax_assessment'     // שומת מס הכנסה
  | 'unknown_tax';

export interface TaxDocumentScan {
  documents: TaxDocument[];
  totalWithheld: number;           // סך ניכוי מס במקור שנמצא
  totalGross: number;
  taxYear: number | null;
  summary: string;
  messages: AgentMessage[];
  scannedAt: Date;
}

// ────────────────────────────────────────────────────────────────
// Keyword patterns for classification
// ────────────────────────────────────────────────────────────────

const PATTERNS: { type: TaxDocumentType; keywords: RegExp[] }[] = [
  {
    type: 'withholding_certificate',
    keywords: [
      /ניכוי\s*מס\s*במקור/i,
      /אישור\s*ניכוי/i,
      /withholding\s*tax/i,
      /certificate\s*of\s*withholding/i,
      /tax\s*withholding/i,
      /ניכוי\s*מס/i,
    ],
  },
  {
    type: 'form_857',
    keywords: [
      /טופס\s*857/i,
      /form\s*857/i,
      /857/,
      /דיווח\s*שנתי\s*ללקוח/i,
      /הצהרת\s*לקוח/i,
    ],
  },
  {
    type: 'form_106',
    keywords: [
      /טופס\s*106/i,
      /form\s*106/i,
      /106\b/,
      /תלוש\s*שכר\s*שנתי/i,
      /אישור\s*שכר/i,
    ],
  },
  {
    type: 'bituach_leumi',
    keywords: [
      /ביטוח\s*לאומי/i,
      /bituach\s*leumi/i,
      /national\s*insurance/i,
      /דמי\s*ביטוח/i,
      /אישור\s*תשלום\s*ביטוח/i,
    ],
  },
  {
    type: 'vat_refund',
    keywords: [
      /זיכוי\s*מע"מ/i,
      /vat\s*refund/i,
      /החזר\s*מע"מ/i,
      /מע"מ\s*זכות/i,
    ],
  },
  {
    type: 'income_tax_assessment',
    keywords: [
      /שומת\s*מס/i,
      /שומה\s*עצמית/i,
      /שומת\s*הכנסה/i,
      /tax\s*assessment/i,
      /פקיד\s*שומה/i,
    ],
  },
];

/** Build Gmail search query targeting tax documents */
const TAX_GMAIL_QUERY = [
  '"ניכוי מס במקור"',
  '"אישור ניכוי"',
  '"טופס 857"',
  '"טופס 106"',
  '"ביטוח לאומי"',
  '"withholding tax"',
  '"form 106"',
  '"form 857"',
  '"tax certificate"',
  '"vat refund"',
  '"זיכוי מעמ"',
  '"שומת מס"',
].join(' OR ');

// ────────────────────────────────────────────────────────────────
// Classification helpers
// ────────────────────────────────────────────────────────────────

function classifyText(text: string): TaxDocumentType {
  for (const { type, keywords } of PATTERNS) {
    if (keywords.some((re) => re.test(text))) return type;
  }
  return 'unknown_tax';
}

function extractAmount(text: string): number | null {
  // Look for ₪ / ILS amounts near "ניכוי" or "מס"
  const patterns = [
    /ניכוי[^₪\d]*([₪]?\s*[\d,]+(?:\.\d{1,2})?)/i,
    /מס\s*שנוכה[^₪\d]*([₪]?\s*[\d,]+(?:\.\d{1,2})?)/i,
    /withholding[^₪\d$]*\$?([\d,]+(?:\.\d{1,2})?)/i,
    /([₪][\d,]+(?:\.\d{1,2})?)/,
    /([\d,]+(?:\.\d{1,2})?)\s*₪/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const raw = m[1].replace(/[₪,\s]/g, '');
      const n = parseFloat(raw);
      if (!isNaN(n) && n > 0 && n < 10_000_000) return n;
    }
  }
  return null;
}

function extractTaxYear(text: string): number | null {
  const currentYear = new Date().getFullYear();
  const re = /\b(20\d{2})\b/g;
  const years: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const y = parseInt(m[1]);
    if (y >= 2015 && y <= currentYear) years.push(y);
  }
  if (!years.length) return null;
  // Return most recent year found
  return Math.max(...years);
}

// ────────────────────────────────────────────────────────────────
// Main agent entry point
// ────────────────────────────────────────────────────────────────

export async function runTaxDocumentAgent(
  userId: string,
  accessToken?: string,
  maxResults = 50,
): Promise<TaxDocumentScan> {
  const messages: AgentMessage[] = [];
  const log = (content: string) =>
    messages.push({ role: 'agent', agentName: 'document-agent', content, timestamp: new Date() });

  log('מתחיל סריקת מסמכי מס...');

  const documents: TaxDocument[] = [];

  // ── Step 1: Scan Gmail ──────────────────────────────────────────
  try {
    const gmail = accessToken 
      ? getGmailClient(accessToken)
      : await getGmailClientForUser(userId).catch(() => null);

    if (gmail) {
      log('מחפש מסמכי מס ב-Gmail...');
      const query = `(${TAX_GMAIL_QUERY}) newer_than:3y`;
      const msgs = await listMessages(gmail, query, maxResults);
      log(`נמצאו ${msgs.length} הודעות Gmail רלוונטיות`);

      for (const { id } of msgs.slice(0, 40)) {
        try {
          const detail = await getMessageDetails(gmail, id, 'metadata');
          const headers: Record<string, string> = {};
          for (const h of detail.payload?.headers || []) {
            headers[h.name.toLowerCase()] = h.value;
          }
          const subject = headers['subject'] || '';
          const from = headers['from'] || '';
          const dateRaw = headers['date'] || '';
          const snippet: string = detail.snippet || '';
          const combined = `${subject} ${snippet}`;
          const type = classifyText(combined);
          if (type === 'unknown_tax' && !/(מס|tax|withhold|ניכוי|ביטוח)/i.test(combined)) continue;

          const attachmentCount = (detail.payload?.parts || []).filter(
            (p: any) => p.filename && p.filename.length > 0,
          ).length;

          const withholdingAmount = extractAmount(combined) ?? undefined;
          const taxYear = extractTaxYear(combined) ?? undefined;

          // Extract sender name from "Name <email>"
          const senderMatch = from.match(/^(.+?)\s*<(.+?)>$/);
          const senderName = senderMatch ? senderMatch[1].trim().replace(/"/g, '') : from;
          const senderEmail = senderMatch ? senderMatch[2] : from;

          documents.push({
            id: `gmail-${id}`,
            type,
            source: 'gmail',
            gmailMessageId: id,
            subjectLine: subject,
            senderName,
            senderEmail,
            date: dateRaw,
            withholdingAmount,
            taxYear,
            rawSnippet: snippet,
            attachmentCount,
            processed: false,
          });
        } catch {
          // skip individual message errors
        }
      }
    } else {
      log('אין גישה ל-Gmail — מדלג על סריקת מייל');
    }
  } catch (err) {
    log(`שגיאה בסריקת Gmail: ${err instanceof Error ? err.message : 'שגיאה לא ידועה'}`);
  }

  // ── Step 2: Check uploaded documents for withholding references ─
  try {
    log('בודק חשבוניות קיימות לניכוי מס במקור...');
    const { invoices: allInvoices } = await listInvoicesFirebase(userId, { page: 1, limit: 1000 });
    const invoices = allInvoices.filter((inv: Record<string, unknown>) => Number(inv.withholdingTax ?? 0) > 0);

    for (const inv of invoices as Record<string, unknown>[]) {
      const withholdingTax = Number(inv.withholdingTax);
      if (!withholdingTax) continue;
      const rawDate = inv.date ? new Date(inv.date as string) : null;
      const dateStr = rawDate ? rawDate.toISOString().slice(0, 10) : undefined;
      const taxYear = rawDate ? rawDate.getFullYear() : undefined;

      documents.push({
        id: `invoice-${String(inv.id ?? '')}`,
        type: 'withholding_certificate',
        source: 'upload',
        senderName: inv.senderName != null ? String(inv.senderName) : undefined,
        date: dateStr,
        withholdingAmount: withholdingTax,
        grossAmount: inv.totalAmount != null ? Number(inv.totalAmount) : undefined,
        taxYear,
        rawSnippet: `חשבונית ${String(inv.invoiceNumber ?? '')} — ניכוי מס: ₪${withholdingTax.toLocaleString('he-IL')}`,
        attachmentCount: 0,
        processed: true,
      });
    }
    log(`נמצאו ${invoices.length} חשבוניות עם ניכוי מס במקור`);
  } catch {
    // non-critical
  }

  // ── Step 3: Summarize ──────────────────────────────────────────
  const totalWithheld = documents.reduce((s, d) => s + (d.withholdingAmount || 0), 0);
  const totalGross = documents.reduce((s, d) => s + (d.grossAmount || 0), 0);

  const byType: Record<string, number> = {};
  for (const d of documents) {
    byType[d.type] = (byType[d.type] || 0) + 1;
  }

  const typeLabels: Record<TaxDocumentType, string> = {
    withholding_certificate: 'אישורי ניכוי מס במקור',
    form_857: 'טפסי 857',
    form_106: 'טפסי 106',
    bituach_leumi: 'אישורי ביטוח לאומי',
    vat_refund: 'זיכויי מע"מ',
    income_tax_assessment: 'שומות מס',
    unknown_tax: 'מסמכי מס אחרים',
  };

  const summaryParts = Object.entries(byType).map(
    ([type, count]) => `${typeLabels[type as TaxDocumentType] || type}: ${count}`,
  );

  const taxYear = documents.find((d) => d.taxYear)?.taxYear || null;

  const summary = [
    `נמצאו ${documents.length} מסמכי מס.`,
    summaryParts.length ? summaryParts.join(' · ') : '',
    totalWithheld > 0
      ? `סך ניכוי מס במקור: ₪${totalWithheld.toLocaleString('he-IL', { maximumFractionDigits: 0 })}`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  log(summary);

  return {
    documents,
    totalWithheld,
    totalGross,
    taxYear,
    summary,
    messages,
    scannedAt: new Date(),
  };
}
