export type GmailAttachmentRole =
  | 'primary_invoice'
  | 'payment_receipt'
  | 'supporting_report'
  | 'withholding_tax'
  | 'tax_archive';

export interface GmailAttachmentRoleInput {
  filename: string;
  mimeType?: string | null;
  rawText?: string | null;
  subject?: string | null;
}

export function isWithholdingTaxDocumentText(rawText: string, filename = ''): boolean {
  const combined = `${rawText} ${filename}`.toLowerCase();
  const patterns = [
    /אישור\s*ניכוי\s*מס\s*במקור/,
    /ניכוי\s*מס\s*במקור/,
    /withholding\s*(?:tax\s*)?certificate/i,
    /withholding\s*tax/i,
    /ניכוי_מס/,
    /nikouy/i,
  ];
  return patterns.some((pattern) => pattern.test(combined));
}

export function isPaymentReceiptDocumentText(rawText: string, filename = ''): boolean {
  const combined = `${rawText} ${filename}`;
  const hasReceiptHeading = (
    /קבלה\s*(?:\([^)]*תשלומים[^)]*\))?/i.test(combined) ||
    /\([^)]*םימולשת[^)]*\)\s*הלבק/i.test(combined) ||
    /(?:payment\s+)?receipt\s*(?:no|number|#|\()/i.test(combined)
  );
  return hasReceiptHeading && !/חשבונית\s*מס\s*(?:\/|-)?\s*קבלה|הלבק\/סמ\s+תינובשח|tax\s+invoice\s*(?:\/|-)?\s*receipt/i.test(combined);
}

export function isPaymentNotificationDocumentText(rawText: string, filename = ''): boolean {
  const combined = `${rawText} ${filename}`;
  return /הודעת\s*תשלום|םולשת\s*תעדוה|payment\s+(?:notification|advice)|remittance\s+advice/i.test(combined);
}

export function isTaxComplianceArchiveDocumentText(
  rawText: string,
  subject = '',
  filename = '',
): boolean {
  const combined = `${rawText} ${subject} ${filename}`.toLowerCase();
  const patterns = [
    /דוח\s*מע[״"']מ/,
    /תצהיר\s*מע[״"']מ/,
    /דו[״"']ח\s*מע[״"']מ/,
    /טופס\s*(?:6[23]|מע[״"']מ)/,
    /מס\s*ערך\s*מוסף\s*(?:תקופתי|חודשי|שנתי|דו\s*חודשי)/,
    /vat\s*return/i,
    /vat\s*report/i,
    /דוח\s*ניכויים/,
    /דוח\s*שנתי\s*(?:מס|הכנסה)/,
    /annual\s*tax\s*summary/i,
  ];
  return patterns.some((pattern) => pattern.test(combined));
}

function classifyPumpyFilename(filename: string): GmailAttachmentRole | null {
  const normalized = filename.trim();
  if (/^DR\d+_\d+S_\d{6}\.pdf$/i.test(normalized)) {
    return 'primary_invoice';
  }
  if (/^DR\d+_\d+D[12]_\d{6}\.pdf$/i.test(normalized)) {
    return 'supporting_report';
  }
  return null;
}

function looksLikeSupportingReport(rawText: string, filename: string): boolean {
  const combined = `${filename}\n${rawText}`;
  return /דו[״"']?ח\s+(?:ריכוז|פירוט)|רכישות\s+(?:ריכוז|פירוט)|לתשלוםהנחה|ברוטו\s*רכישות/.test(combined);
}

export function classifyGmailAttachmentRole(input: GmailAttachmentRoleInput): GmailAttachmentRole {
  const filenameRole = classifyPumpyFilename(input.filename);
  if (filenameRole) return filenameRole;

  const rawText = input.rawText || '';
  // A remittance notice may mention withholding tax, but it is still only
  // supporting evidence and must never become the tax invoice itself.
  if (isPaymentNotificationDocumentText(rawText, input.filename)) return 'supporting_report';
  // A payment receipt can include a withholding line. Its explicit document
  // heading is stronger evidence than the embedded "withholding tax" wording.
  if (isPaymentReceiptDocumentText(rawText, input.filename)) return 'payment_receipt';
  if (isWithholdingTaxDocumentText(rawText, input.filename)) return 'withholding_tax';
  if (isTaxComplianceArchiveDocumentText(rawText, input.subject || '', input.filename)) return 'tax_archive';
  if (looksLikeSupportingReport(rawText, input.filename)) return 'supporting_report';
  return 'primary_invoice';
}
