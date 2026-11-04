import type {
  InvoiceDataExtractionOwnerContext,
  InvoiceDataExtractionPrompt,
} from '@/lib/invoice-data-extraction/types';

/**
 * CRITICAL Israeli bookkeeping rules encoded in this prompt
 * (per il-invoice-organizer skill):
 *
 * 1. VAT 1/6 Rule (כלל השישית):
 *    When only the gross (VAT-inclusive) total is printed:
 *      VAT = total × (18 / 118)   ← CORRECT
 *      VAT ≠ total × 0.18          ← WRONG (off by ~15%)
 *    Example: ₪1,180 total → VAT = ₪180, net = ₪1,000
 *
 * 2. Osek Patur (עוסק פטור):
 *    VAT-exempt suppliers issue receipts (קבלה), NOT tax invoices.
 *    Their documents have NO VAT line. Never extract VAT from them.
 *
 * 3. Credit Notes (חשבונית זיכוי, code 310):
 *    All amounts are NEGATIVE reversals of the original invoice.
 *
 * 4. Hebrew OCR gotchas (il-invoice-organizer gotchas section):
 *    ו (vav) / ז (zayin) are frequently swapped by OCR engines.
 *    ם (final-mem) / ס (samekh) are frequently swapped.
 *    Prefer printed digit sequences over character-inferred values.
 */

const FIELD_PROMPTS: Array<{ name: string; prompt?: string }> = [
  {
    name: 'Document Type',
    prompt:
      'One of: ' +
      'tax_invoice (חשבונית מס, codes 300/305 — allows VAT deduction), ' +
      'tax_invoice_receipt (חשבונית מס/קבלה, code 305), ' +
      'receipt (קבלה only, code 320 — NO VAT deduction possible; used by Osek Patur), ' +
      'other for payment notifications (הודעת תשלום), remittance advice, and supporting reports, ' +
      'credit_note (חשבונית זיכוי, code 310 — output negative amounts), ' +
      'proforma (חשבונית פרופורמה, code 330 — not a tax document), ' +
      'other.',
  },
  {
    name: 'Vat Exempt Supplier',
    prompt:
      'Return true if the supplier is explicitly identified as עוסק פטור (Osek Patur / VAT-exempt dealer). ' +
      'Only return true when the supplier is explicitly identified as "עוסק פטור". ' +
      'A receipt-only heading or a missing VAT line is not enough: marketplace payment receipts can come from VAT-registered companies. ' +
      'Return false otherwise.',
  },
  {
    name: 'Income Or Expense',
    prompt: 'Return income, expense, or unknown according to issuer/recipient identity rules.',
  },
  { name: 'Issuer Name' },
  {
    name: 'Issuer Tax ID',
    prompt:
      'Israeli business tax ID of issuer/supplier/vendor/seller. Digits only. ' +
      '9 digits with Luhn-style check digit. Never treat as an amount.',
  },
  { name: 'Recipient Name' },
  {
    name: 'Recipient Tax ID',
    prompt: 'Israeli business tax ID of recipient/customer/bill-to. Digits only when present.',
  },
  {
    name: 'Document Number',
    prompt: 'Primary identifier (Invoice #, Receipt #, or Document #).',
  },
  {
    name: 'Allocation Number',
    prompt:
      'מספר הקצאה — the SHAAM-allocated authorization number for transactions above threshold ' +
      '(≥₪5,000 from June 2026; ≥₪10,000 Jan–May 2026). Return empty string if absent.',
  },
  { name: 'Document Date', prompt: 'Date the document was issued. Return YYYY-MM-DD.' },
  {
    name: 'Currency',
    prompt:
      'ISO 4217 code. Examples: ILS, USD, EUR, GBP, JPY. Default ILS for Israeli documents. ' +
      'Foreign currency invoices (non-ILS) require Bank of Israel exchange rate conversion for VAT.',
  },
  {
    name: 'Subtotal Amount',
    prompt:
      'Amount BEFORE VAT (סכום לפני מע"מ). Full stop decimal, no currency symbol. ' +
      'If only gross total is visible: net = total − (total × 18/118). ' +
      'NEVER use: net = total − (total × 0.18).',
  },
  {
    name: 'VAT Amount',
    prompt:
      'VAT amount only (סכום מע"מ). Full stop decimal, no currency symbol. ' +
      'CRITICAL — Israeli 1/6 rule (כלל השישית): ' +
      'If only gross total is known → VAT = total × (18/118) = total × 0.152542... ' +
      'Example: total ₪1,180 → VAT = ₪180. ' +
      'NEVER: VAT = total × 0.18 (gives ₪212.40 — WRONG). ' +
      'For credit_note: Output negative amounts. ' +
      'For Osek Patur receipts: VAT = 0.',
  },
  {
    name: 'Total Amount',
    prompt:
      'Final gross total including VAT (סכום כולל מע"מ). Full stop decimal, no currency symbol. ' +
      'Do not use tax IDs, document numbers, allocation numbers, or concatenated OCR digits. ' +
      'For credit_note: Output a negative amount.',
  },
  {
    name: 'Withholding Tax Amount',
    prompt:
      'ניכוי מס במקור — tax withheld at source. Search ALL pages of uploaded files. ' +
      'May appear in supporting documents separate from the main invoice.',
  },
  { name: 'Net Paid Amount', prompt: 'Amount actually paid after withholding deduction, if shown.' },
  {
    name: 'Suggested Category',
    prompt:
      'Israeli Tax Authority expense category code. Use one of: ' +
      'salary (שכר עבודה, code 10), subcontractors (קבלני משנה, code 20), ' +
      'rent (שכירות, code 30), office (ציוד משרדי, code 40), ' +
      'telecom (תקשורת, code 50), professional_services (שירותים מקצועיים, code 60), ' +
      'vehicle (רכב, code 70), travel (נסיעות, code 80), ' +
      'marketing (שיווק, code 90), insurance (ביטוח, code 100), ' +
      'depreciation (פחת, code 110), other (אחר, code 999). ' +
      'Return empty string if unclear.',
  },
  {
    name: 'Needs Review',
    prompt: 'true if any required accounting field is uncertain, conflicting, or missing.',
  },
  {
    name: 'Review Reasons',
    prompt:
      'Short reasons separated by semicolons; empty string if none. ' +
      'Always flag: missing supplier TIN, VAT inconsistency, Osek Patur supplier, ' +
      'foreign currency, missing allocation number when required, or credit note.',
  },
  {
    name: 'Extraction Evidence',
    prompt: 'Brief evidence for classification, amounts, and withholding tax location.',
  },
  {
    name: 'Line Items',
    prompt:
      'JSON array string of line items with description, quantity, unitPrice, amount. ' +
      'Empty array string if none.',
  },
];

function uniqueNonEmpty(values: Array<string | null | undefined>): string[] {
  return [
    ...new Set(
      values
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value)),
    ),
  ];
}

export function buildInvoiceDataExtractionPrompt(
  ownerContext: InvoiceDataExtractionOwnerContext = {},
): InvoiceDataExtractionPrompt {
  const ownerNames = uniqueNonEmpty([
    ...(ownerContext.businessNames || []),
    ...(ownerContext.userNames || []),
  ]);
  const ownerTaxId = ownerContext.ownerTaxId?.replace(/\D/g, '') || '';

  const ownerLine = [
    ownerTaxId
      ? `The user's Israeli tax ID / עוסק מורשה is ${ownerTaxId}. Never treat this number as subtotal, VAT, total, withholding tax, net paid amount, or any money value. If this number appears, classify it only as issuerTaxId or recipientTaxId depending on document side.`
      : 'User/owner tax ID is not configured.',
    ownerNames.length
      ? `User/business names: ${ownerNames.join(', ')}.`
      : 'User/business names are not configured.',
  ].join(' ');

  return {
    fields: FIELD_PROMPTS,
    general_prompt: [
      'Extract Israeli accounting document data from all uploaded files.',
      ownerLine,
      'If the user is the recipient/customer/bill-to, classify as expense.',
      'If the user is the issuer/supplier/vendor/seller, classify as income.',
      'If classification is unclear or conflicting, return unknown and set Needs Review to true.',
      'Search all uploaded files for withholding tax (ניכוי מס במקור); it may appear in supporting pages.',
      'Marketplace pairing rule: a tax invoice supplies net/VAT/gross. Its matching payment receipt supplies withholding tax and net paid only. Link them and never create a second taxable transaction from the receipt.',
      'Payment notifications (הודעת תשלום / remittance advice), including 10bis-style notices, are supporting evidence. Never classify them as tax invoices and never infer VAT from their gross/net difference.',
      'When several dates appear, prefer תאריך החשבונית / invoice date. Do not replace it with generation date, payment date, charge date, service period, or a line-item date.',
      'For narrow thermal receipts, accept RTL OCR where the numeric value appears before its Hebrew label; validate the selected net, VAT, and total as a consistent triple.',
      'Digital-receipt HTML shells that contain no embedded transaction amount must remain incomplete and require manual review. Never invent values from scripts, URLs, filenames, or email metadata.',
      'Do not infer accounting fields from filename or email sender alone.',
      'Return empty string for missing fields. Do not invent values.',
      'Amounts must be strings using full stop as decimal separator, without currency symbols or thousands separators.',
      'Dates must be YYYY-MM-DD.',
      'Do not treat tax IDs, identity numbers, document numbers, allocation numbers, or concatenated OCR digits as money totals.',
      // 1/6 rule — the single most common AI mistake on Israeli invoices
      'VAT 1/6 RULE (כלל השישית): When extracting VAT from a gross total use VAT = total × (18/118). NEVER use VAT = total × 0.18 — that is wrong. Example: gross ₪1,180 → VAT = ₪180, net = ₪1,000.',
      // OCR corrections per il-invoice-organizer skill gotchas
      'Hebrew OCR note: ו (vav) and ז (zayin) are frequently confused by OCR. Similarly ם (final-mem) and ס (samekh) are confused. Prefer printed numeric sequences over character-inferred values.',
      // Credit notes
      'Credit notes (חשבונית זיכוי, code 310): all returned amounts and VAT MUST be negative numbers.',
      // Osek Patur
      'Osek Patur (עוסק פטור): if the supplier is VAT-exempt, VAT Amount must be 0, Vat Exempt Supplier must be true, and Document Type must be receipt.',
    ].join(' '),
  };
}
