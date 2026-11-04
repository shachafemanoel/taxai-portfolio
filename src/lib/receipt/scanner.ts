/**
 * Israeli Receipt Scanner
 * OCR and parse Israeli receipts with Hebrew/English text
 * Based on israeli-receipt-scanner skill
 */

import { ai, GEMINI_FLASH } from '@/lib/ai/genkit';
import { extractTextFromImageForAnalysis } from '@/lib/ai/document-preprocess';
import { generateJsonFromGemma } from '@/lib/ai/gemma-client';
import { getHuggingFaceApiKey } from '@/lib/env/server-app-hosting-env';
import { parseMoney } from '@/lib/accounting/parse-money';
import { buildExpenseVatAssessment } from '@/lib/vat/expense-vat-assessment';
import type { ClaimEligibility, ExpenseVatAssessment } from '@/lib/vat/types';
import { convertToIls } from '@/lib/currency/boi-exchange-rates';

export type DocumentType = 'tax_invoice' | 'receipt' | 'tax_invoice_receipt' | 'proforma';
export type PaymentMethod = 'credit_card' | 'cash' | 'bank_transfer' | 'digital_wallet';

export interface ReceiptLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface ReceiptMerchant {
  nameHe: string;
  nameEn?: string;
  vatRegistration?: string;
  branch?: string;
  address?: string;
}

export interface ReceiptPayment {
  method: PaymentMethod;
  cardLastFour?: string;
  installments: number;
}

export interface ReceiptExtractionMeta {
  confidence: number;
  parserVersion: string;
  source: 'image' | 'text';
  detectedLayout:
    | 'supermarket'
    | 'gas_station'
    | 'restaurant'
    | 'online_purchase'
    | 'general';
  merchantMatchedCategory: string;
  allocationNumber?: string;
}

export interface ReceiptReviewMeta {
  needsReview: boolean;
  warnings: string[];
  reviewReasons: string[];
  blockingReasons: string[];
}

export interface ReceiptAnalysis {
  extractionMeta: ReceiptExtractionMeta;
  vatMeta: ExpenseVatAssessment;
  reviewMeta: ReceiptReviewMeta;
}

export interface ScannedReceipt extends ReceiptAnalysis {
  documentType: DocumentType;
  merchant: ReceiptMerchant;
  documentNumber?: string;
  allocationNumber?: string;
  date: string; // YYYY-MM-DD
  time?: string;
  items: ReceiptLineItem[];
  subtotal: number;
  vatRate: number;
  vatAmount: number;
  total: number;
  currency: string;
  payment: ReceiptPayment;
  category: string;
  categoryHe: string;
  confidence: number;
  needsReview: boolean;
  reviewReasons: string[];
  claimEligibility: ClaimEligibility;
  deductibilityRatio: number;
  deductibleVat: number;
  blockedVat: number;
  warnings?: string[];
}

/**
 * Category mappings for Israeli expenses
 */
export const ISRAELI_EXPENSE_CATEGORIES = {
  groceries: { en: 'groceries', he: 'מזון ומכולת', merchants: ['שופרסל', 'רמי לוי', 'יוחננוף', 'אושר עד', 'חצי חינם', 'ויקטורי'] },
  fuel: { en: 'fuel', he: 'דלק', merchants: ['פז', 'סונול', 'דלק', 'תן', 'סגולה', 'פאמפי', 'pumpi', 'דור אלון'] },
  office: { en: 'office', he: 'ציוד משרדי', merchants: ['אופיס דיפו', 'קרוויץ', 'פנינת המשרד'] },
  food: { en: 'food', he: 'ארוחות ואירוח', merchants: ['מסעדה', 'קפה', 'ארומה', 'גרג', 'לנדוור'] },
  transport: { en: 'transport', he: 'תחבורה', merchants: ['חניון', 'רב קו', 'גט', 'אפליקציה'] },
  software: { en: 'software', he: 'תוכנה', merchants: ['microsoft', 'google', 'adobe', 'aws', 'azure'] },
  professional_services: { en: 'professional_services', he: 'שירותים מקצועיים', merchants: ['רואה חשבון', 'עורך דין', 'יועץ'] },
  telecom: { en: 'telecom', he: 'תקשורת', merchants: ['סלקום', 'פרטנר', 'הוט', 'בזק', '019', 'גולן'] },
  insurance: { en: 'insurance', he: 'ביטוח', merchants: ['ביטוח', 'הראל', 'מגדל', 'כלל', 'מנורה'] },
  electricity: { en: 'electricity', he: 'חשמל', merchants: ['חברת חשמל'] },
  water: { en: 'water', he: 'מים', merchants: ['מי', 'תאגיד מים'] },
  rent: { en: 'rent', he: 'שכירות', merchants: ['שכירות', 'דמי שכירות'] },
  accounting: { en: 'accounting', he: 'הנהלת חשבונות', merchants: ['רו"ח', 'רואה חשבון'] },
  marketing: { en: 'marketing', he: 'שיווק', merchants: ['פייסבוק', 'גוגל', 'מודעות', 'פרסום'] },
  other: { en: 'other', he: 'הוצאות כלליות', merchants: [] },
};

const ITEM_CATEGORY_KEYWORDS: Array<{
  category: string;
  categoryHe: string;
  keywords: string[];
}> = [
  {
    category: 'fuel',
    categoryHe: 'דלק',
    keywords: ['דלק', 'תדלוק', 'בנזין', 'סולר', 'אוקטן', '95', '98', 'ליטר'],
  },
  {
    category: 'food',
    categoryHe: 'ארוחות ואירוח',
    keywords: ['ארוחה', 'קפה', 'אספרסו', 'קפוצ׳ינו', 'מסעדה', 'שירות', 'טיפ'],
  },
  {
    category: 'groceries',
    categoryHe: 'מזון ומכולת',
    keywords: ['חלב', 'לחם', 'גבינה', 'עגבניה', 'מלפפון', 'שופרסל', 'רמי לוי'],
  },
  {
    category: 'office',
    categoryHe: 'ציוד משרדי',
    keywords: ['עט', 'דיו', 'מחברת', 'קלסר', 'נייר', 'אופיס'],
  },
  {
    category: 'transport',
    categoryHe: 'תחבורה',
    keywords: ['חניה', 'אגרה', 'רב קו', 'מונית', 'נסיעה'],
  },
];

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function coerceNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    return parseMoney(value, { strongContext: true }) ?? 0;
  }
  return 0;
}

function normalizeDigits(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '');
}

function validateIsraeliTaxIdFormat(value: string | undefined): boolean {
  return normalizeDigits(value).length === 9;
}

function categorizeItemDescription(item: ReceiptLineItem): { category: string; categoryHe: string } {
  const text = item.description.toLowerCase();
  for (const rule of ITEM_CATEGORY_KEYWORDS) {
    if (rule.keywords.some((keyword) => text.includes(keyword.toLowerCase()))) {
      return { category: rule.category, categoryHe: rule.categoryHe };
    }
  }
  return { category: 'other', categoryHe: 'הוצאות כלליות' };
}

function deriveSplitAllocations(
  items: ReceiptLineItem[],
  fallbackCategory: string,
  fallbackCategoryHe: string,
): Array<{ category: string; categoryHe: string; amount: number }> {
  const totals = new Map<string, { categoryHe: string; amount: number }>();
  for (const item of items) {
    const amount = item.total > 0 ? item.total : item.unitPrice * Math.max(item.quantity, 1);
    if (amount <= 0) continue;
    const detected = categorizeItemDescription(item);
    const shouldKeepOther = detected.category === 'other' && fallbackCategory === 'fuel';
    const key =
      detected.category === 'other' && !shouldKeepOther
        ? fallbackCategory
        : detected.category;
    const label =
      detected.category === 'other' && !shouldKeepOther
        ? fallbackCategoryHe
        : detected.categoryHe;
    const existing = totals.get(key);
    totals.set(key, {
      categoryHe: label,
      amount: roundMoney((existing?.amount ?? 0) + amount),
    });
  }

  if (!totals.size) {
    return [{ category: fallbackCategory, categoryHe: fallbackCategoryHe, amount: 0 }];
  }

  return Array.from(totals.entries()).map(([category, value]) => ({
    category,
    categoryHe: value.categoryHe,
    amount: value.amount,
  }));
}

function detectReceiptLayout(
  merchantName: string,
  items: ReceiptLineItem[],
): ReceiptExtractionMeta['detectedLayout'] {
  const merchant = merchantName.toLowerCase();
  const itemsText = items.map((item) => item.description.toLowerCase()).join(' ');

  if (['שופרסל', 'רמי לוי', 'יוחננוף', 'אושר עד', 'ויקטורי'].some((name) => merchant.includes(name.toLowerCase()))) {
    return 'supermarket';
  }
  if (['פז', 'סונול', 'דלק', 'דור אלון', 'ten'].some((name) => merchant.includes(name.toLowerCase())) || /(דלק|תדלוק|בנזין|סולר)/.test(itemsText)) {
    return 'gas_station';
  }
  if (['מסעדה', 'קפה', 'ארומה', 'גרג', 'לנדוור'].some((name) => merchant.includes(name.toLowerCase())) || /(שירות|טיפ|ארוחה|קפה)/.test(itemsText)) {
    return 'restaurant';
  }
  if (/(משלוח|shipping|order|הזמנה)/.test(itemsText)) {
    return 'online_purchase';
  }
  return 'general';
}

function computeConfidence(parsed: Record<string, unknown>, warnings: string[]): number {
  const explicit = typeof parsed.confidence === 'number' ? parsed.confidence : undefined;
  if (explicit != null) {
    return Math.max(0, Math.min(1, explicit));
  }

  let score = 0.9;
  if (!parsed.documentNumber) score -= 0.05;
  if (!parsed.date) score -= 0.08;
  if (!parsed.merchant || typeof parsed.merchant !== 'object') score -= 0.12;
  score -= Math.min(0.35, warnings.length * 0.08);
  return Math.max(0.2, roundMoney(score));
}

function validateReceiptAnalysis(params: {
  documentType: DocumentType;
  date: string;
  subtotal: number;
  vatAmount: number;
  total: number;
  vatRate: number;
  items: ReceiptLineItem[];
  currency: string;
  supplierTaxId?: string;
}): { warnings: string[]; reviewReasons: string[] } {
  const validation = validateVatCalculation(
    params.subtotal,
    params.vatAmount,
    params.total,
    params.vatRate,
  );
  const warnings = [...validation.warnings];
  const reviewReasons: string[] = [];

  const parsedDate = new Date(`${params.date}T00:00:00.000Z`);
  if (!Number.isNaN(parsedDate.getTime()) && parsedDate.getTime() > Date.now()) {
    warnings.push('התאריך במסמך הוא עתידי');
    reviewReasons.push('תאריך המסמך בעתיד');
  }

  const itemTotal = roundMoney(params.items.reduce((sum, item) => sum + (item.total || 0), 0));
  if (params.items.length > 0 && Math.abs(itemTotal - params.subtotal) > 0.1) {
    warnings.push(
      `סכום השורות אינו תואם לסכום לפני מע"מ: צפוי ${params.subtotal.toFixed(2)} אך התקבל ${itemTotal.toFixed(2)}`,
    );
    reviewReasons.push('סכום השורות אינו תואם לסכום לפני מע"מ');
  }

  if (params.currency !== 'ILS') {
    warnings.push('המטבע במסמך אינו ש"ח');
    reviewReasons.push('המסמך אינו בש"ח');
  }

  if ((params.documentType === 'tax_invoice' || params.documentType === 'tax_invoice_receipt') && !validateIsraeliTaxIdFormat(params.supplierTaxId)) {
    warnings.push('חסר או לא תקין מספר עוסק/ח.פ. של הספק');
    reviewReasons.push('חסר או לא תקין מספר עוסק/ח.פ. של הספק');
  }

  if (params.documentType === 'receipt' || params.documentType === 'proforma') {
    reviewReasons.push('המסמך אינו חשבונית מס תקפה לניכוי מע"מ');
  }

  return { warnings, reviewReasons };
}

/**
 * Auto-categorize based on merchant name and items
 */
export function categorizeMerchant(merchantName: string, items: ReceiptLineItem[]): {
  category: string;
  categoryHe: string;
} {
  const lowerMerchant = merchantName.toLowerCase();

  for (const [key, info] of Object.entries(ISRAELI_EXPENSE_CATEGORIES)) {
    if (info.merchants.some(m => lowerMerchant.includes(m.toLowerCase()))) {
      return { category: info.en, categoryHe: info.he };
    }
  }

  // Check items for clues
  const itemDescriptions = items.map(i => i.description.toLowerCase()).join(' ');
  if (
    itemDescriptions.includes('דלק') ||
    itemDescriptions.includes('תדלוק') ||
    itemDescriptions.includes('בנזין') ||
    itemDescriptions.includes('סולר') ||
    itemDescriptions.includes('אוקטן')
  ) {
    return { category: 'fuel', categoryHe: 'דלק' };
  }
  if (itemDescriptions.includes('מסעדה') || itemDescriptions.includes('ארוחה')) {
    return { category: 'food', categoryHe: 'ארוחות ואירוח' };
  }

  return { category: 'other', categoryHe: 'הוצאות כלליות' };
}

/**
 * Validate VAT calculation
 */
export function validateVatCalculation(
  subtotal: number,
  vatAmount: number,
  total: number,
  vatRate: number = 0.18
): { valid: boolean; warnings: string[] } {
  const warnings: string[] = [];

  // Check VAT calculation
  const expectedVat = Math.round(subtotal * vatRate * 100) / 100;
  const vatDiff = Math.abs(vatAmount - expectedVat);
  if (vatDiff > 0.10) {
    warnings.push(
      `חישוב המע"מ אינו תואם: צפוי ${expectedVat.toFixed(2)} אך התקבל ${vatAmount.toFixed(2)}`
    );
  }

  // Check total calculation
  const expectedTotal = Math.round((subtotal + vatAmount) * 100) / 100;
  const totalDiff = Math.abs(total - expectedTotal);
  if (totalDiff > 0.10) {
    warnings.push(
      `הסכום הכולל אינו תואם: צפוי ${expectedTotal.toFixed(2)} אך התקבל ${total.toFixed(2)}`
    );
  }

  return { valid: warnings.length === 0, warnings };
}

function receiptSystemInstructions() {
  return `You are an expert Israeli receipt and invoice OCR system.

You specialize in extracting data from Israeli receipts containing mixed Hebrew (RTL) and English (LTR) text.

Israeli Receipt Types:
- Tax Invoice (חשבונית מס): Contains VAT registration number, itemized VAT
- Receipt (קבלה): Simple proof of payment without VAT breakdown
- Tax Invoice/Receipt (חשבונית מס / קבלה): Combined document (most common in retail)
- Proforma Invoice (חשבונית עסקה): Preliminary, not valid for VAT deduction

Key fields to extract:
1. Document type (look for headers: "חשבונית מס", "קבלה", etc.)
2. Merchant name in Hebrew (שם העסק)
3. VAT registration number (מספר עוסק מורשה / ח.פ.) - 9 digits
4. Branch/address (כתובת)
5. Date (תאריך) - Israeli format DD/MM/YYYY
6. Time (שעה)
7. Receipt/invoice number (מספר חשבונית / קבלה)
8. Line items with quantities and prices
9. Subtotal (סכום לפני מע"מ)
10. VAT amount (מע"מ) - currently 18% in Israel
11. Total (סה"כ / סה"כ לתשלום)
12. Payment method (אמצעי תשלום)

Important:
- Israeli VAT rate is 18% as of 2025
- Date format is DD/MM/YYYY
- Amounts are in NIS (₪) unless otherwise stated
- Extract allocation number (מספר הקצאה) when it appears on large supplier tax invoices
- Return a confidence score between 0 and 1 based on extraction quality
- Osek Patur (עוסק פטור) suppliers issue receipts with 0 VAT. Set vatExemptSupplier=true if this is the case.

Return ONLY valid JSON with no additional text.`;
}

function receiptUserPrompt(preExtractedText: string) {
  return `Scan this Israeli receipt and extract all financial data.

Return ONLY a valid JSON object with this structure:
{
  "documentType": "tax_invoice_receipt",
  "merchant": {
    "nameHe": "<Hebrew merchant name>",
    "nameEn": "<English name if available>",
    "vatRegistration": "<9-digit number>",
    "branch": "<branch name>",
    "address": "<full address>"
  },
  "documentNumber": "<receipt/invoice number>",
  "allocationNumber": "<allocation number if present>",
  "date": "<YYYY-MM-DD>",
  "time": "<HH:MM>",
  "items": [
    {
      "description": "<item description in Hebrew>",
      "quantity": <number>,
      "unitPrice": <number>,
      "total": <number>
    }
  ],
  "subtotal": <number>,
  "vatRate": 0.18,
  "vatAmount": <number>,
  "total": <number>,
  "currency": "ILS",
  "vatExemptSupplier": <boolean>,
  "payment": {
    "method": "credit_card|cash|bank_transfer|digital_wallet",
    "cardLastFour": "<last 4 digits if card>",
    "installments": <number>
  },
  "confidence": <number between 0 and 1>
}

${preExtractedText ? `\nExtracted text (may contain OCR errors):\n${preExtractedText}` : ''}`;
}

export async function buildReceiptAnalysisFromParsed(parsed: Record<string, unknown>): Promise<ScannedReceipt> {
  const merchant = (parsed.merchant as Record<string, unknown>) || {};
  const payment = (parsed.payment as Record<string, unknown>) || {};
  const items = Array.isArray(parsed.items) ? parsed.items : [];

  const lineItems = items.map((row: unknown) => {
    const item = row && typeof row === 'object' ? (row as Record<string, unknown>) : {};
    return {
      description: String(item.description ?? ''),
      quantity: coerceNumber(item.quantity),
      unitPrice: coerceNumber(item.unitPrice),
      total: coerceNumber(item.total),
    };
  });

  const { category, categoryHe } = categorizeMerchant(
    String(merchant.nameHe ?? ''),
    lineItems,
  );

  const subtotal = coerceNumber(parsed.subtotal);
  const vatAmount = coerceNumber(parsed.vatAmount);
  const total = coerceNumber(parsed.total);
  const vatRate = coerceNumber(parsed.vatRate) || 0.18;
  const documentType = (parsed.documentType as ScannedReceipt['documentType']) || 'receipt';
  const date =
    typeof parsed.date === 'string' && parsed.date
      ? parsed.date
      : new Date().toISOString().slice(0, 10);
  const currency = typeof parsed.currency === 'string' ? parsed.currency : 'ILS';
  const vatExemptSupplier = parsed.vatExemptSupplier === true;
  const allocationNumber =
    parsed.allocationNumber != null ? String(parsed.allocationNumber) : undefined;

  let exchangeRate: number | undefined;
  let amountIls: number | undefined;

  if (currency !== 'ILS' && currency !== '₪') {
    try {
      const fx = await convertToIls(total, currency);
      if (fx) {
        exchangeRate = fx.rate;
        amountIls = fx.amountIls;
      }
    } catch (e) {
      console.warn('[scanner] FX fetch failed', e);
    }
  }

  const validation = validateReceiptAnalysis({
    documentType,
    date,
    subtotal,
    vatAmount,
    total,
    vatRate,
    items: lineItems,
    currency,
    supplierTaxId:
      merchant.vatRegistration != null ? String(merchant.vatRegistration) : undefined,
  });
  const confidence = computeConfidence(parsed, validation.warnings);
  const splitAllocations = deriveSplitAllocations(lineItems, category, categoryHe);
  const vatMeta = buildExpenseVatAssessment({
    date: new Date(`${date}T00:00:00.000Z`),
    totalAmount: total,
    vat: vatAmount,
    category,
    categoryHe,
    documentType,
    supplierTaxId:
      merchant.vatRegistration != null ? String(merchant.vatRegistration) : null,
    currency,
    allocationNumber,
    splitAllocations,
    warnings: validation.warnings,
    reviewReasons: validation.reviewReasons,
    isConfidenceLow: confidence < 0.72,
    vatExemptSupplier,
    exchangeRate,
    amountIls,
  });
  const reviewMeta: ReceiptReviewMeta = {
    needsReview: vatMeta.claimEligibility !== 'claimable',
    warnings: validation.warnings,
    reviewReasons: vatMeta.reviewReasons,
    blockingReasons:
      vatMeta.claimEligibility === 'claimable' ? [] : vatMeta.reviewReasons,
  };
  const extractionMeta: ReceiptExtractionMeta = {
    confidence,
    parserVersion: 'receipt-intelligence-v1',
    source: parsed.source === 'text' ? 'text' : 'image',
    detectedLayout: detectReceiptLayout(String(merchant.nameHe ?? ''), lineItems),
    merchantMatchedCategory: category,
    allocationNumber,
  };

  return {
    documentType,
    merchant: {
      nameHe: String(merchant.nameHe ?? ''),
      nameEn: merchant.nameEn != null ? String(merchant.nameEn) : undefined,
      vatRegistration:
        merchant.vatRegistration != null ? String(merchant.vatRegistration) : undefined,
      branch: merchant.branch != null ? String(merchant.branch) : undefined,
      address: merchant.address != null ? String(merchant.address) : undefined,
    },
    documentNumber:
      parsed.documentNumber != null ? String(parsed.documentNumber) : undefined,
    allocationNumber,
    date,
    time: parsed.time != null ? String(parsed.time) : undefined,
    items: lineItems,
    subtotal,
    vatRate,
    vatAmount,
    total,
    currency,
    payment: {
      method: (payment.method as ReceiptPayment['method']) || 'cash',
      cardLastFour:
        payment.cardLastFour != null ? String(payment.cardLastFour) : undefined,
      installments: coerceNumber(payment.installments) || 1,
    },
    category,
    categoryHe,
    confidence,
    needsReview: reviewMeta.needsReview,
    reviewReasons: reviewMeta.reviewReasons,
    claimEligibility: vatMeta.claimEligibility,
    deductibilityRatio: vatMeta.deductibilityRatio,
    deductibleVat: vatMeta.deductibleVat,
    blockedVat: vatMeta.blockedVat,
    extractionMeta,
    vatMeta,
    reviewMeta,
    warnings: validation.warnings,
  };
}

export type ReceiptAiProvider = 'gemini' | 'gemma';

export function resolveReceiptAiProvider(): ReceiptAiProvider {
  const explicit = process.env.RECEIPT_AI_PROVIDER?.trim().toLowerCase();
  if (explicit === 'gemma') return 'gemma';
  if (explicit === 'gemini') return 'gemini';
  if (getHuggingFaceApiKey()) return 'gemma';
  return 'gemini';
}

/** Base64 image prefix sniffing when the client strips the data URL (camera often yields PNG/WebP). */
export function resolveReceiptImageMimeType(base64Image: string, explicit?: string | null): string {
  if (explicit && /^image\/[a-zA-Z0-9.+-]+$/i.test(explicit)) {
    return explicit;
  }
  const head = base64Image.slice(0, 32).replace(/\s/g, '');
  if (head.startsWith('/9j')) return 'image/jpeg';
  if (head.startsWith('iVBORw0KGgo')) return 'image/png';
  if (head.startsWith('R0lGOD')) return 'image/gif';
  if (head.startsWith('UklGR')) return 'image/webp';
  return 'image/jpeg';
}

/**
 * Scan receipt from image using Gemini Vision
 */
async function scanReceiptWithGemini(
  base64Image: string,
  text?: string,
  imageMimeType = 'image/jpeg',
): Promise<ScannedReceipt> {
  const preExtractedText = base64Image
    ? await extractTextFromImageForAnalysis(base64Image, imageMimeType, text || '')
    : (text || '').trim();

  const systemInstructions = receiptSystemInstructions();
  const userPromptText = receiptUserPrompt(preExtractedText);

  // Build multimodal content parts for Genkit
  const userContent: Array<{ text: string } | { media: { url: string; contentType: string } }> = [
    { text: userPromptText },
  ];

  if (base64Image) {
    userContent.push({
      media: {
        url: `data:${imageMimeType};base64,${base64Image}`,
        contentType: imageMimeType,
      },
    });
  }

  const response = await ai.generate({
    model: GEMINI_FLASH,
    messages: [
      { role: 'system', content: [{ text: systemInstructions }] },
      { role: 'user', content: userContent as any },
    ],
    output: { format: 'json' },
  });

  const jsonText = response.text || '';
  const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Failed to extract JSON from receipt scan');

  const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
  parsed.source = base64Image ? 'image' : 'text';
  return buildReceiptAnalysisFromParsed(parsed);
}

/**
 * Scan receipt using Gemma multimodal JSON (same field contract as OpenAI path).
 */
export async function scanReceiptWithGemma(
  base64Image: string,
  text?: string,
  imageMimeType = 'image/jpeg',
): Promise<ScannedReceipt> {
  const preExtractedText = base64Image
    ? await extractTextFromImageForAnalysis(base64Image, imageMimeType, text || '')
    : (text || '').trim();

  const parsed = await generateJsonFromGemma({
    systemText: receiptSystemInstructions(),
    userText: receiptUserPrompt(preExtractedText),
    inlineParts: base64Image
      ? [{ mimeType: imageMimeType, data: base64Image }]
      : undefined,
  });
  parsed.source = base64Image ? 'image' : 'text';

  return buildReceiptAnalysisFromParsed(parsed);
}

export async function scanReceipt(
  base64Image: string,
  text?: string,
  mimeType?: string | null,
): Promise<ScannedReceipt> {
  const imageMimeType = resolveReceiptImageMimeType(base64Image, mimeType);
  const provider = resolveReceiptAiProvider();
  if (provider === 'gemma') {
    return scanReceiptWithGemma(base64Image, text, imageMimeType);
  }
  return scanReceiptWithGemini(base64Image, text, imageMimeType);
}

/**
 * Convert scanned receipt to expense record format
 */
export function receiptToExpense(receipt: ScannedReceipt) {
  return {
    description: `${receipt.merchant.nameHe}${receipt.merchant.branch ? ` - ${receipt.merchant.branch}` : ''}`,
    amount: receipt.subtotal,
    vat: receipt.vatAmount,
    totalAmount: receipt.total,
    date: new Date(receipt.date),
    category: receipt.category,
    senderName: receipt.merchant.nameHe,
    senderTaxId: receipt.merchant.vatRegistration,
    invoiceNumber: receipt.documentNumber,
    currency: receipt.currency,
    contentRaw: JSON.stringify(receipt.items),
    extractionMeta: {
      ...receipt.extractionMeta,
      allocationNumber: receipt.allocationNumber ?? null,
      merchant: receipt.merchant,
      documentType: receipt.documentType,
    },
    vatMeta: receipt.vatMeta,
    reviewMeta: receipt.reviewMeta,
  };
}
