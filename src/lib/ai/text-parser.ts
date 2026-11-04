/**
 * Regex/heuristic-based parser for Israeli invoices and receipts.
 * Used as a fallback when Gemini AI is unavailable.
 */

import { ExtractedInvoice } from './processor';
import { extractIsraeliFinancialLines } from '@/lib/vat/israeli-financial-lines';

/** Parse a number string like "1,234.56" or "1234.56" or "1,234" */
function parseNumber(raw: string): number | null {
  const cleaned = raw.replace(/[,\s]/g, '');
  const n = parseFloat(cleaned);
  return isNaN(n) ? null : n;
}

/** Find the first number after a matching pattern */
function extractNumberAfterPattern(text: string, pattern: RegExp): number | null {
  const match = text.match(pattern);
  if (!match) return null;
  for (let i = match.length - 1; i >= 1; i--) {
    const n = parseNumber(match[i]);
    if (n !== null && n > 0) return n;
  }
  return null;
}

/** Detect currency from text — returns 'USD', 'EUR', or 'ILS' */
export function detectCurrency(text: string): 'USD' | 'EUR' | 'ILS' {
  // Strong USD signals
  if (/\$\s*[\d,]+/.test(text) || /USD/i.test(text) || /US\s*dollar/i.test(text)) return 'USD';
  // Strong EUR signals
  if (/€\s*[\d,]+|[\d,]+\s*€/.test(text) || /EUR/i.test(text) || /euro/i.test(text)) return 'EUR';
  return 'ILS';
}

/** Sanity-check an extracted amount — must be a plausible invoice total */
function isPlausibleAmount(n: number): boolean {
  return n > 0 && n < 1_000_000;
}

/** Extract totalAmount from text */
function extractTotal(text: string): number | null {
  const patterns = [
    /([\d,]+\.?\d*)\s*[:₪$€﷼]?\s*לתשלום\s*כ?["״']?סה/,
    /([\d,]+\.?\d*)\s*[:₪$€﷼]?\s*בסכום/,
    /סה[״"']כ\s*לתשלום\s*[₪$€:﷼]?\s*([\d,]+\.?\d*)/,
    /סה[״"']כ\s*כולל\s*מע[״"']מ\s*[₪$€:﷼]?\s*([\d,]+\.?\d*)/,
    /סכום\s*כולל\s*[₪$€:﷼]?\s*([\d,]+\.?\d*)/,
    /(?:grand\s*)?total\s*[₪$€:﷼]?\s*([\d,]+\.?\d*)/i,
    /סה[״"']כ\s*[₪$€:﷼]?\s*([\d,]+\.?\d*)/,
    /TOTAL\s*[₪$€:﷼]?\s*([\d,]+\.?\d*)/,
    /amount\s+due\s*[₪$€:﷼]?\s*([\d,]+\.?\d*)/i,
    /invoice\s+total\s*[₪$€:﷼]?\s*([\d,]+\.?\d*)/i,
    /([\d,]+\.?\d*)\s*[₪$€:﷼]?\s*מ["״']?עמ\s+ללוכ\s+כ["״']?הס/,
  ];
  for (const pattern of patterns) {
    const result = extractNumberAfterPattern(text, pattern);
    if (result !== null && isPlausibleAmount(result)) return result;
  }
  return null;
}

/** Extract VAT amount from text */
function extractVat(text: string): number | null {
  const patterns = [
    /מע[״"']מ\s*[₪:﷼]?\s*([\d,]+\.?\d*)/,
    /VAT\s*[₪:﷼]?\s*([\d,]+\.?\d*)/i,
    /מס\s*ערך\s*מוסף\s*[₪:﷼]?\s*([\d,]+\.?\d*)/,
    /([\d,]+\.?\d*)\s*[:₪﷼]?\s*(?:18(?:[.,]00)?%\s*)?מע[״"']מ/,
  ];
  for (const pattern of patterns) {
    const result = extractNumberAfterPattern(text, pattern);
    if (result !== null && isPlausibleAmount(result)) return result;
  }
  return null;
}

/** Extract amount before VAT */
function extractAmountBeforeVat(text: string): number | null {
  const patterns = [
    /לפני\s*מע[״"']מ\s*[₪:﷼]?\s*([\d,]+\.?\d*)/,
    /סכום\s*לפני\s*[₪:﷼]?\s*([\d,]+\.?\d*)/,
    /sub\s*total\s*[₪:﷼]?\s*([\d,]+\.?\d*)/i,
    /([\d,]+\.?\d*)\s*[:₪﷼]?\s*כ?["״']?סה(?!\s*לתשלום)/,
    /([\d,]+\.?\d*)\s*[₪:﷼]?\s*מ["״']?עמ\s+אלל\s+כ["״']?הס/,
  ];
  for (const pattern of patterns) {
    const result = extractNumberAfterPattern(text, pattern);
    if (result !== null && result > 0) return result;
  }
  return null;
}

/** Extract withholding tax (Hebrew + English; courier emails e.g. Wolt) */
function extractWithholdingTax(text: string): number | null {
  const patterns = [
    /סכום[ \t]*הניכוי[ \t]*:[ \t]*-?[ \t]*[₪:﷼NIS]?[ \t]*([\d,]+\.?\d*)/,
    /-?[ \t]*([\d,]+\.?\d*)[ \t]*[₪:﷼NIS]?[ \t]*:?[ \t]*סכום[ \t]*הניכוי/,
    /-?[ \t]*([\d,]+\.?\d*)[ \t]*[₪:﷼NIS]?[ \t]*:?[ \t]*יוכינה[ \t]*םוכס/,
    /ניכוי\s*מס\s*במקור\s*[₪:﷼NIS]?\s*([\d,]+\.?\d*)/,
    /ניכוי\s*מס\s*[₪:﷼NIS]?\s*([\d,]+\.?\d*)/,
    /מס\s*במקור\s*[₪:﷼NIS]?\s*([\d,]+\.?\d*)/,
    /withholding\s*(?:tax)?\s*[₪:﷼NIS]?\s*([\d,]+\.?\d*)/i,
    /(?:tax|income\s*tax)\s*withheld\s*[:\s]*[₪NIS]?\s*([\d,]+\.?\d*)/i,
    /withheld\s*(?:from\s*)?(?:payment|amount|tax)\s*[:\s]*[₪NIS]?\s*([\d,]+\.?\d*)/i,
    /deducted\s*(?:at\s*source|tax)\s*[:\s]*[₪NIS]?\s*([\d,]+\.?\d*)/i,
    /ניכוי\s*במקור[^\d]{0,40}([\d,]+\.?\d*)\s*₪/,
  ];
  for (const pattern of patterns) {
    const result = extractNumberAfterPattern(text, pattern);
    if (result !== null && result > 0 && isPlausibleAmount(result)) return result;
  }
  return null;
}

/** Standalone helper for Gmail body / HTML snippets */
export function extractWithholdingTaxFromText(text: string): number | null {
  return extractWithholdingTax(text);
}

/** Extract the net amount actually transferred from a payment receipt. */
export function extractNetPaymentFromText(text: string): number | null {
  const patterns = [
    /סכום[ \t]*סופי[ \t]*לתשלום[ \t]*:[ \t]*[₪:﷼NIS]?[ \t]*([\d,]+\.?\d*)/,
    /([\d,]+\.?\d*)[ \t]*[₪:﷼NIS]?[ \t]*:?[ \t]*סכום[ \t]*סופי[ \t]*לתשלום/,
    /([\d,]+\.?\d*)[ \t]*[₪:﷼NIS]?[ \t]*:?[ \t]*םולשתל[ \t]*יפוס[ \t]*םוכס/,
    /סכום\s*ביניים\s*[:\s]\s*[₪:﷼NIS]?\s*([\d,]+\.?\d*)/,
    /net\s+(?:payment|amount)\s*[:\s]\s*[₪:﷼NIS]?\s*([\d,]+\.?\d*)/i,
  ];
  for (const pattern of patterns) {
    const result = extractNumberAfterPattern(text, pattern);
    if (result !== null && isPlausibleAmount(result)) return result;
  }
  return null;
}

/** Extract invoice number */
function extractInvoiceNumber(text: string): string | null {
  const patterns = [
    /חשבונית\s*מס\s*[\/-]\s*קבלה\s*(?:מספר|מס['׳']?)\s*[:#]?\s*(\d[\d\-\/]*)/,
    /חשבונית\s*מס\s*(?:מספר|מס['׳']?)\s*[:#]?\s*(\d[\d\-\/]*)/,
    /חשבונית\s*(?:מספר|מס['׳']?)\s*[:#]?\s*(\d[\d\-\/]*)/,
    /מספר\s*חשבונית\s*[:#]?\s*(\d[\d\-\/]*)/,
    /מספר\s*קבלה\s*[:#]?\s*(\d[\d\-\/]*)/,
    /קבלה\s*(?:מספר|מס['׳']?)\s*[:#]?\s*(\d[\d\-\/]*)/,
    /אסמכתא\s*[:#]?\s*(\d[\d\-\/]*)/,
    /invoice\s*(?:no|number|#)?\s*[:#.]?\s*(\d[\d\-\/]*)/i,
    /receipt\s*(?:no|number|#)?\s*[:#.]?\s*(\d[\d\-\/]*)/i,
    /מס['׳']\s*אסמכתא\s*[:#]?\s*(\d[\d\-\/]*)/,
    /(\d[\d\-\/]*)\s*(?:מס(?:פר)?\s*חשבונית|חשבונית\s*מס|מס['׳']\s*חשבונית)/,
    /(\d[\d\-\/]*)\s*(?:מס(?:פר)?\s*קבלה|קבלה)/,
    /(\d[\d\-\/]*)\s*:רפסמ\s+הלבק\/סמ\s+תינובשח/,
    /(\d[\d\-\/]*)\s+רפסמ\s+סמ\s+תינובשח/,
    /(\d[\d\-\/]*)\s+סמ\s+תינובשח/,
    /סמ\s+תינובשח[\s\S]{0,160}?(\d{5,})\s*:רפסמ/,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

/** Extract Israeli tax ID (ח.פ / ע.מ / מספר עוסק) */
function extractTaxId(text: string): string | null {
  const patterns = [
    /ח\.?פ\.?\s*[:#]?\s*(\d{8,9})/,
    /פ\.?ח\.?\s*[:#]?\s*(\d{8,9})/,
    /ע\.?מ\.?\s*[:#]?\s*(\d{8,9})/,
    /עוסק\s*(?:מורשה|פטור)\s*[:#]?\s*(\d{8,9})/,
    /מספר\s*עוסק\s*[:#]?\s*(\d{8,9})/,
    /ח['׳']\.\s*פ['׳']?\.\s*[:#]?\s*(\d{8,9})/,
    /ע['׳']\.\s*מ['׳']?\.\s*[:#]?\s*(\d{8,9})/,
    /(?:tax\s*id|vat\s*(?:reg|id|number))\s*[:#]?\s*(\d{8,9})/i,
    /(\d{8,9})\s*[:#]?\s*(?:מורשה\s*עוסק|עוסק\s*מורשה|ח\.?פ\.?|ע\.?מ\.?)/,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function normalizeIsraeliDate(raw: string): string | null {
  const dateMatch = raw.match(/(\d{1,2})[\/\.\-](\d{1,2})[\/\.\-](\d{4})/);
  if (dateMatch) {
    const [, day, month, year] = dateMatch;
    const d = parseInt(day);
    const m = parseInt(month);
    const y = parseInt(year);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const shortDateMatch = raw.match(/(\d{1,2})[\/\.\-](\d{1,2})[\/\.\-](\d{2})(?!\d)/);
  if (shortDateMatch) {
    const [, day, month, yearShort] = shortDateMatch;
    const d = parseInt(day);
    const m = parseInt(month);
    const y = 2000 + parseInt(yearShort);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const isoMatch = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return isoMatch[0];

  return null;
}

/** Prefer the accounting document date over generation, payment, service, or charge dates. */
function extractDate(text: string): string | null {
  const date = '(\\d{1,2}[\\/.-]\\d{1,2}[\\/.-]\\d{2,4}|\\d{4}-\\d{2}-\\d{2})';
  const prioritized = [
    new RegExp(`תאריך\\s*(?:ה)?חשבונית\\s*[:#]?\\s*${date}`),
    new RegExp(`${date}\\s*[:#]?\\s*תינובשחה?\\s+ךיראת`),
    new RegExp(`${date}\\s*[:#]?\\s*תינובשח\\s+ךיראת`),
    new RegExp(`(?:invoice|document)\\s+date\\s*[:#]?\\s*${date}`, 'i'),
    new RegExp(`תאריך\\s*(?:ה)?מסמך\\s*[:#]?\\s*${date}`),
    new RegExp(`תאריך\\s*[:#]?\\s*${date}`),
    new RegExp(`${date}\\s*[:#]?\\s*ךיראת`),
  ];
  for (const pattern of prioritized) {
    const match = text.match(pattern);
    const normalized = match?.[1] ? normalizeIsraeliDate(match[1]) : null;
    if (normalized) return normalized;
  }
  return normalizeIsraeliDate(text);
}

function detectDocumentType(text: string): ExtractedInvoice['documentType'] {
  if (/הודעת\s*תשלום|םולשת\s*תעדוה|payment\s+(?:notification|advice)|remittance\s+advice/i.test(text)) return 'other';
  if (/חשבונית\s*מס\s*[\/-]\s*קבלה|הלבק\/סמ\s+תינובשח|tax\s+invoice\s*[\/-]\s*receipt/i.test(text)) return 'tax_invoice_receipt';
  if (/חשבונית\s*(?:עסקה|פרופורמה)|proforma/i.test(text)) return 'proforma';
  if (/קבלה|הלבק|receipt/i.test(text) && !/חשבונית\s*מס|סמ\s+תינובשח|tax\s+invoice/i.test(text)) return 'receipt';
  if (/חשבונית\s*מס|סמ\s+תינובשח|tax\s+invoice/i.test(text)) return 'tax_invoice';
  return 'other';
}

/** Guess category from text keywords */
function guessCategory(text: string): string | null {
  const lower = text.toLowerCase();
  const categories: [string[], string][] = [
    [['דלק', 'fuel', 'תדלוק', 'בנזין', 'סולר', 'אוקטן', 'סונול', 'פז', 'דור אלון', 'delek', 'pumpi', 'פאמפי'], 'fuel'],
    [['מזון', 'food', 'מסעדה', 'restaurant', 'אוכל', 'wolt', 'תן ביס', '10bis', 'bolt food'], 'food'],
    [['תוכנה', 'software', 'saas', 'cloud', 'aws', 'azure', 'google cloud', 'heroku', 'vercel', 'railway', 'digital ocean'], 'software'],
    [['רכב', 'auto', 'car', 'gett', 'uber', 'yango', 'חניה', 'parking'], 'transport'],
    [['חשמל', 'electricity', 'חברת חשמל'], 'electricity'],
    [['מים', 'water', 'מקורות'], 'water'],
    [['טלפון', 'phone', 'סלולר', 'cellcom', 'partner', 'hot mobile', 'pelephone', '012', '013', '019'], 'telecom'],
    [['אינטרנט', 'internet', 'bezeq', 'בזק'], 'telecom'],
    [['משרד', 'office', 'ציוד משרדי'], 'office'],
    [['ביטוח', 'insurance'], 'insurance'],
    [['שכירות', 'rent', 'שכ"ד'], 'rent'],
    [['הנהלת חשבונות', 'רואה חשבון', 'accounting', 'accountant'], 'accounting'],
    [['פרסום', 'advertising', 'google ads', 'facebook ads', 'marketing'], 'marketing'],
    [['עורך דין', 'יועץ', 'ייעוץ', 'consultant', 'professional'], 'professional_services'],
  ];
  for (const [keywords, category] of categories) {
    for (const kw of keywords) {
      if (lower.includes(kw)) return category;
    }
  }
  return null;
}

function extractSenderName(text: string): string | null {
  const lines = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .replace(/^[\s,:;'"״׳()\-.]+/, '')
        .replace(/[\s,:;'"״׳()\-.]+$/, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);

  const blocked =
    /(לכבוד|לקוח|תאריך|חשבונית|תקופת|הפקה|שעת|כ.?סה|מע.?מ|בסכום|חיוב|תשלומים|כמות|מחיר|עוסק מורשה|טל|פקס|ווצאפ|ת\.ד|חשבון|מספר|מקור)/i;
  const businessHint =
    /(בע["״]?מ|חברה|פאמפי|pumpi|פז|סונול|דלק|ten|דור אלון|אלון|סגולה|סולר)/i;

  for (const line of lines.slice(0, 12)) {
    if (blocked.test(line)) continue;
    if (!/[a-zA-Z\u0590-\u05FF]{2,}/.test(line)) continue;
    if (businessHint.test(line)) return line;
  }

  for (const line of lines.slice(0, 8)) {
    if (blocked.test(line)) continue;
    if (!/[a-zA-Z\u0590-\u05FF]{3,}/.test(line)) continue;
    return line;
  }

  return null;
}

function getIssuerText(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const lichvodIndex = lines.findIndex((line) =>
    /^[\s,.:;'"״׳-]*(לכבוד|לכבוד:|בכבוד|עבור|שם\s*הלקוח|שם\s*הלקוח:|לקוח\s*:|to\s*:|bill\s*to\s*:)/i.test(
      line,
    ),
  );
  if (lichvodIndex > 0) {
    return lines.slice(0, lichvodIndex).join('\n');
  }
  return lines.slice(0, Math.max(6, Math.ceil(lines.length * 0.45))).join('\n');
}

/**
 * Extract invoice data from raw text using regex patterns.
 * Returns partial data — only fields that could be extracted.
 */
export function extractFromText(text: string): Partial<ExtractedInvoice> {
  const result: Partial<ExtractedInvoice> = {};
  const issuerText = getIssuerText(text);
  const documentType = detectDocumentType(text);
  result.documentType = documentType;

  // Extract amounts
  const totalAmount = extractTotal(text);
  const vat = extractVat(text);
  const amountBeforeVat = extractAmountBeforeVat(text);

  if (totalAmount !== null) {
    result.totalAmount = totalAmount;
    if ((documentType === 'receipt' || /עוסק\s*פטור/.test(text)) && vat === null) {
      result.vat = 0;
      result.amount = totalAmount;
    } else if (vat !== null) {
      result.vat = vat;
      result.amount = amountBeforeVat ?? Math.round((totalAmount - vat) * 100) / 100;
    } else if (amountBeforeVat !== null) {
      result.amount = amountBeforeVat;
      result.vat = Math.round((totalAmount - amountBeforeVat) * 100) / 100;
    } else {
      result.vat = Math.round((totalAmount - totalAmount / 1.18) * 100) / 100;
      result.amount = Math.round((totalAmount / 1.18) * 100) / 100;
    }
  } else if (amountBeforeVat !== null) {
    result.amount = amountBeforeVat;
    if (vat !== null) {
      result.vat = vat;
      result.totalAmount = Math.round((amountBeforeVat + vat) * 100) / 100;
    } else {
      result.vat = Math.round(amountBeforeVat * 0.18 * 100) / 100;
      result.totalAmount = Math.round(amountBeforeVat * 1.18 * 100) / 100;
    }
  }

  // Withholding tax
  const wht = extractWithholdingTax(text);
  if (wht !== null) result.withholdingTax = wht;

  // Invoice number
  const invNum = extractInvoiceNumber(text);
  if (invNum) result.invoiceNumber = invNum;

  // Tax ID
  const taxId = extractTaxId(issuerText) || extractTaxId(text);
  if (taxId) result.senderTaxId = taxId;

  // Date
  const date = extractDate(text);
  if (date) result.date = date;

  // Category
  const category = guessCategory(text);
  if (category) result.category = category;

  const senderName = extractSenderName(issuerText) || extractSenderName(text);
  if (senderName) result.senderName = senderName;

  result.currency = detectCurrency(text);

  if (documentType === 'tax_invoice' || documentType === 'tax_invoice_receipt') {
    const financial = extractIsraeliFinancialLines(text, {
      currency: result.currency,
      sourceRole: 'primary_invoice',
    });
    if (financial && financial.confidence >= 0.8) {
      result.amount = financial.amount;
      result.vat = financial.vat;
      result.totalAmount = financial.totalAmount;
    }
  }

  // For non-ILS currencies, VAT doesn't apply (or is embedded differently) — clear defaults
  if (result.currency !== 'ILS') {
    // Keep amounts as-is but don't assume 17% VAT
    if (result.totalAmount && !result.vat) {
      result.vat = 0;
      result.amount = result.totalAmount;
    }
  }

  return result;
}
