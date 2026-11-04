import { ExtractedInvoiceSchema } from './schemas/extracted-invoice';
import { z } from 'zod';
/**
 * Israeli document types per the receipt-scanner skill.
 * Only tax_invoice and tax_invoice_receipt are valid for claiming input VAT deductions.
 * proforma (חשבונית עסקה) is NOT valid for VAT deduction.
 */
export type IsraeliDocumentType =
  | 'tax_invoice'          // חשבונית מס
  | 'receipt'              // קבלה
  | 'tax_invoice_receipt'  // חשבונית מס / קבלה (most common in retail)
  | 'proforma'             // חשבונית עסקה — NOT valid for VAT deduction
  | 'other';

export type ExtractedInvoice = z.infer<typeof ExtractedInvoiceSchema>;

export type AnalyzeInvoiceOptions = {
  imageMimeType?: string;
  pdfDataUrl?: string;
  pdfFilename?: string;
};
