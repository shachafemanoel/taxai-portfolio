/**
 * Router-Worker-Critic — Schema Definitions
 *
 * Two responsibilities:
 *
 * 1. GEMINI RESPONSE SCHEMAS  (passed to generationConfig.responseSchema)
 *    Instruct the model to return a specific JSON structure.
 *    Defined as plain objects compatible with the Gemini SDK's Schema type.
 *
 * 2. ZOD RUNTIME VALIDATORS  (used after the model responds)
 *    Validate and parse the raw JSON returned by each agent.
 *    Provides type-safe access and catches hallucinated / malformed responses.
 */

import { z } from 'zod';

// ─── Gemini SDK schema type helpers ───────────────────────────────────────────
//
// We define the schema shape using plain string literals that match the Gemini
// API's SchemaType enum values. This avoids a hard dependency on the SDK's
// internal enum at build time while remaining fully compatible at runtime.

type GeminiSchemaType = 'object' | 'string' | 'number' | 'integer' | 'boolean' | 'array';

interface GeminiPropertySchema {
  type: GeminiSchemaType;
  description?: string;
  enum?: string[];
  nullable?: boolean;
  items?: GeminiPropertySchema;
  properties?: Record<string, GeminiPropertySchema>;
  required?: string[];
}

interface GeminiObjectSchema {
  type: 'object';
  description?: string;
  properties: Record<string, GeminiPropertySchema>;
  required: string[];
}

// ─── 1. Router Agent — Gemini responseSchema ──────────────────────────────────
//
// Passed to GEMINI_FLASH (Gemini 2.5 Flash) via generationConfig.responseSchema.

// Constrains the model to return exactly these fields in JSON.

export const ROUTER_RESPONSE_SCHEMA: GeminiObjectSchema = {
  type: 'object',
  description: 'Triage result for a single financial document.',
  properties: {
    isValid: {
      type: 'boolean',
      description:
        'True when the document is a processable financial document ' +
        '(invoice, receipt, credit note). False for photos, contracts, ' +
        'personal documents, or anything without clear financial figures.',
    },
    category: {
      type: 'string',
      enum: ['income', 'expense'],
      description:
        '"income" when the business received money (the document was issued ' +
        'TO the business, e.g. an invoice the business sent to a client, or ' +
        'a receipt for payment received). ' +
        '"expense" when the business paid money (supplier invoice, purchase receipt).',
    },
    documentType: {
      type: 'string',
      enum: ['invoice', 'receipt', 'credit_note', 'other'],
      description:
        '"invoice" = tax invoice (חשבונית מס). ' +
        '"receipt" = payment receipt (קבלה). ' +
        '"credit_note" = credit memo / refund document. ' +
        '"other" = legitimate financial document but none of the above.',
    },
    confidence: {
      type: 'number',
      description:
        'Your confidence in the category and documentType classification, 0.0–1.0. ' +
        'Use 1.0 only when both fields are unambiguous. ' +
        'Use 0.5 when the document is ambiguous.',
    },
    rejectionReason: {
      type: 'string',
      nullable: true,
      description:
        'Short English reason for isValid=false. ' +
        'Omit (or set to null) when isValid=true.',
    },
  },
  required: ['isValid', 'category', 'documentType', 'confidence'],
};

// ─── 2. Worker Agent — Gemini responseSchema ──────────────────────────────────
//
// Passed to GEMINI_PRO (Gemini 2.5 Pro) via generationConfig.responseSchema.

// The Worker only runs when the Router marks the document as valid.

export const WORKER_RESPONSE_SCHEMA: GeminiObjectSchema = {
  type: 'object',
  description: 'Deep financial field extraction from a verified document.',
  properties: {
    issuerName: {
      type: 'string',
      nullable: true,
      description:
        'Full name of the entity at the TOP of the document — the one who ' +
        'issued/sent it. For Israeli invoices this is the seller or service ' +
        'provider. Return null if completely absent or illegible.',
    },
    issuerTaxId: {
      type: 'string',
      nullable: true,
      description:
        'Tax / VAT registration number of the issuer. ' +
        'Israeli format: 9-digit osek murshe (מספר עוסק מורשה / ח.פ.). ' +
        'Return only digits, no dashes. Null if not present.',
    },
    recipientName: {
      type: 'string',
      nullable: true,
      description:
        'Name of the recipient / customer — "לכבוד", "Bill To", "שם הלקוח". ' +
        'Null if not named on the document.',
    },
    recipientTaxId: {
      type: 'string',
      nullable: true,
      description: 'Tax ID of the recipient if shown. Null otherwise.',
    },
    documentType: {
      type: 'string',
      enum: ['invoice', 'receipt', 'credit_note', 'other'],
      description: 'Refined document type based on full content review.',
    },
    invoiceNumber: {
      type: 'string',
      nullable: true,
      description:
        'Invoice / receipt serial number as it appears on the document. ' +
        'Preserve original formatting (e.g. "INV-2024-001", "12345"). ' +
        'Null if absent or illegible.',
    },
    invoiceDate: {
      type: 'string',
      nullable: true,
      description:
        'Date the document was issued, in ISO 8601 format: YYYY-MM-DD. ' +
        'Convert all date formats (Hebrew, DD/MM/YYYY, etc.) to this format. ' +
        'Null if absent or unparseable.',
    },
    currency: {
      type: 'string',
      description:
        'ISO 4217 currency code. Default "ILS" when the document uses ₪ or ' +
        'shows "ש"ח" / "NIS" / no explicit symbol on an Israeli document. ' +
        'Use "USD" for $, "EUR" for €, etc.',
    },
    subtotal: {
      type: 'number',
      nullable: true,
      description:
        'Amount BEFORE VAT — "מחיר לפני מע"מ", "net amount", "subtotal". ' +
        'Null when the document only shows a grand total with no breakdown. ' +
        'Never use 0 as a substitute for null.',
    },
    taxAmount: {
      type: 'number',
      nullable: true,
      description:
        'VAT amount — "מע"מ", "מס ערך מוסף", "tax". ' +
        'Must be >= 0. Use null (not 0) when truly absent. ' +
        'Israeli standard VAT: 18% of subtotal (as of 2025).',
    },
    totalAmount: {
      type: 'number',
      nullable: true,
      description:
        'GRAND TOTAL including VAT — "סה"כ לתשלום", "סה"כ כולל מע"מ", ' +
        '"total amount due", "grand total". ' +
        'This is the most important field — extract it even when the breakdown is missing. ' +
        'Null only when genuinely absent.',
    },
    withholdingTax: {
      type: 'number',
      nullable: true,
      description:
        'Withholding tax deducted at source — "ניכוי במקור". ' +
        'Common in Israeli B2B: the payer deducts a percentage and remits it to the ITA. ' +
        'Null when not applicable.',
    },
    category: {
      type: 'string',
      nullable: true,
      description:
        'Business category inferred from the goods/services. ' +
        'Use snake_case English: "software", "consulting", "office_supplies", ' +
        '"transport", "meals_entertainment", "rent", "utilities", "marketing", ' +
        '"legal_accounting", "equipment", "other". ' +
        'Null when unclear.',
    },
    serviceDescription: {
      type: 'string',
      nullable: true,
      description:
        'One-sentence summary of what was purchased or sold. ' +
        'Null when there is no meaningful description beyond a category.',
    },
    extractionConfidence: {
      type: 'number',
      description:
        'Your self-assessed confidence in this extraction, 0.0–1.0. ' +
        '1.0 = every field is clearly legible and internally consistent. ' +
        '0.5 = some fields are estimated or the document quality is poor.',
    },
  },
  required: [
    'issuerName',
    'documentType',
    'invoiceDate',
    'currency',
    'totalAmount',
    'extractionConfidence',
  ],
};

// ─── 3. Self-Correction Agent — Gemini responseSchema ─────────────────────────
//
// Passed to GEMINI_FLASH (Gemini 2.5 Flash) for targeted self-correction.

// The Critic populates `correctionPrompt`; Flash returns only the failing fields.
// We reuse a subset of WORKER_RESPONSE_SCHEMA — only the correctable fields.

export const CORRECTION_RESPONSE_SCHEMA: GeminiObjectSchema = {
  type: 'object',
  description:
    'Corrected values for specific fields that failed validation. ' +
    'Return ONLY the fields listed in the correction prompt, nothing else.',
  properties: {
    issuerName: { type: 'string', nullable: true },
    issuerTaxId: { type: 'string', nullable: true },
    invoiceNumber: { type: 'string', nullable: true },
    invoiceDate: { type: 'string', nullable: true, description: 'YYYY-MM-DD' },
    currency: { type: 'string' },
    subtotal: { type: 'number', nullable: true },
    taxAmount: { type: 'number', nullable: true },
    totalAmount: { type: 'number', nullable: true },
    withholdingTax: { type: 'number', nullable: true },
  },
  // No required fields — only the failing fields are expected back.
  required: [],
};

// ─── Zod runtime validators ───────────────────────────────────────────────────
//
// Used AFTER receiving the model response to validate and type-narrow the JSON.

/** Validates and parses the Router Agent's raw JSON response. */
export const RouterResponseSchema = z.object({
  isValid: z.boolean(),
  category: z.enum(['income', 'expense']),
  documentType: z.enum(['invoice', 'receipt', 'credit_note', 'other']),
  confidence: z.number().min(0).max(1),
  rejectionReason: z.string().nullable().optional(),
});

/** Validates and parses the Worker Agent's raw JSON response. */
export const ExtractedFinancialDataSchema = z.object({
  issuerName: z.string().nullable(),
  issuerTaxId: z.string().nullable().optional().default(null),
  recipientName: z.string().nullable().optional().default(null),
  recipientTaxId: z.string().nullable().optional().default(null),
  documentType: z.enum(['invoice', 'receipt', 'credit_note', 'other']),
  invoiceNumber: z.string().nullable().optional().default(null),
  invoiceDate: z.string().nullable(),
  currency: z.string().min(1).default('ILS'),
  subtotal: z.number().nullable().optional().default(null),
  taxAmount: z.number().min(0).nullable().optional().default(null),
  totalAmount: z.number().nullable(),
  withholdingTax: z.number().nullable().optional().default(null),
  category: z.string().nullable().optional().default(null),
  serviceDescription: z.string().nullable().optional().default(null),
  extractionConfidence: z.number().min(0).max(1),
});

/**
 * Partial schema used to validate the self-correction Flash response.
 * Only fields present in the Critic's correctionPrompt are expected.
 */
export const CorrectionResponseSchema = z.object({
  issuerName: z.string().nullable().optional(),
  issuerTaxId: z.string().nullable().optional(),
  invoiceNumber: z.string().nullable().optional(),
  invoiceDate: z.string().nullable().optional(),
  currency: z.string().optional(),
  subtotal: z.number().nullable().optional(),
  taxAmount: z.number().nullable().optional(),
  totalAmount: z.number().nullable().optional(),
  withholdingTax: z.number().nullable().optional(),
});

export type RouterResponseInput = z.input<typeof RouterResponseSchema>;
export type ExtractedFinancialDataInput = z.input<typeof ExtractedFinancialDataSchema>;
export type CorrectionResponseInput = z.input<typeof CorrectionResponseSchema>;
