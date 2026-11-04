import { z } from 'genkit';

/** Zod mirror of ExtractedInvoice for Genkit flow output validation */
export const ExtractedInvoiceSchema = z.object({
  amount: z.number(),
  vat: z.number(),
  totalAmount: z.number(),
  withholdingTax: z.number().optional(),
  date: z.string(),
  senderName: z.string(),
  senderTaxId: z.string().optional(),
  invoiceNumber: z.string().optional(),
  category: z.string().optional(),
  currency: z.string(),
  /** Natural language description of the invoice for UI display */
  description: z.string().optional(),
  isIncome: z.boolean().optional(),
  /**
   * Israeli document type per the receipt-scanner skill Step 2.
   * tax_invoice and tax_invoice_receipt are valid for input VAT deduction.
   * proforma (חשבונית עסקה) is NOT valid for VAT deduction.
   */
  documentType: z
    .enum(['tax_invoice', 'receipt', 'tax_invoice_receipt', 'proforma', 'other'])
    .optional(),
  branch: z.string().optional(),
  address: z.string().optional(),
  paymentMethod: z.enum(['credit_card', 'cash', 'bank_transfer', 'check', 'digital_wallet', 'other']).optional(),
  cardLastFour: z.string().optional(),
  installments: z.number().optional(),
  /** ISO timestamp when normalization ran — downstream consumers skip re-normalization */
  normalizedAt: z.string().optional(),
  /** How the income/expense decision was reached */
  classificationSource: z.enum(['gpt', 'gpt+issuer_override', 'rag_hint', 'deterministic']).optional(),
  /** Fraction of RAG neighbors that suggest income (0–1) */
  ragClassificationConfidence: z.number().min(0).max(1).optional(),
}).catchall(z.any());

export type ExtractedInvoiceOutput = z.infer<typeof ExtractedInvoiceSchema>;
