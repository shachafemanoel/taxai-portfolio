/**
 * Worker Agent — Financial Data Extractor.
 *
 * Uses GEMINI_PRO (Gemini 2.5 Pro) for precise extraction of financial fields
 * from documents and email text. Only runs when the Router marks the document as valid.
 */

import { ai, GEMINI_PRO } from '@/lib/ai/genkit';
import { WORKER_RESPONSE_SCHEMA, ExtractedFinancialDataSchema } from './schemas';
import type { ExtractedFinancialData, DocumentCategory } from './types';

// ─── Model ────────────────────────────────────────────────────────────────────

/** Allow override via env — useful for testing on accounts without Pro access. */
const WORKER_MODEL =
  process.env.AGENT_WORKER_MODEL?.trim() || GEMINI_PRO;

// ─── System prompt ────────────────────────────────────────────────────────────
//
// Accuracy-first. Bilingual. All Israeli tax specifics are here, not in the Router.

const WORKER_SYSTEM_PROMPT = `
You are a precision financial data extraction specialist for Israeli business documents.
Extract EVERY field accurately. A downstream accounting system will use this data directly.

## Israeli VAT rules (critical)
- VAT rate: 18% from January 2025, 17% before. Apply the correct rate for the document date.
- "מע"מ" = VAT = value added tax
- "סה"כ לפני מע"מ" or "מחיר לפני מע"מ" = subtotal (before VAT)
- "מע"מ" column/row = taxAmount
- "סה"כ כולל מע"מ" or "סה"כ לתשלום" = totalAmount (the grand total)
- "ניכוי במקור" = withholdingTax (deducted by payer, reduces actual payment received)

## Amount extraction rules
1. Extract subtotal, taxAmount, and totalAmount as SEPARATE numbers if shown.
2. If only totalAmount is shown (no breakdown), leave subtotal and taxAmount as null.
3. NEVER derive amounts by calculation — only extract figures explicitly shown on the document.
4. If a number has commas as thousands separators (e.g. 1,250.00), parse it as 1250.
5. Israeli shekel amounts: ₪ or "ש"ח" or "NIS" → currency = "ILS".

## Date extraction rules
- Convert ALL date formats to ISO 8601: YYYY-MM-DD
- Hebrew date "15 בינואר 2025" → "2025-01-15"
- DD/MM/YYYY "15/01/2025" → "2025-01-15"
- If only month and year are shown, use the 1st: "01/2025" → "2025-01-01"

## Tax ID (מספר עוסק / ח.פ.) extraction rules
- Israeli business tax IDs are 9 digits: extract digits only, no dashes or spaces.
- Appears after: "עוסק מורשה", "ח.פ.", "מספר עסק", "ע.מ.", "מ.ע."
- Return null if absent or if fewer than 8 digits found.

## Party identification rules
- issuerName: the entity at the TOP of the document with the logo/letterhead — this is who ISSUED it.
- recipientName: the entity under "לכבוד", "Bill To", "שם הלקוח" — this is who RECEIVED it.
- For income documents (issuer = this business): issuerName = business name, recipientName = client.
- For expense documents (issuer = supplier): issuerName = supplier, recipientName = this business.

## Output
Return strict JSON only. No markdown code blocks, no explanation, no extra keys.
`.trim();

// ─── Input ────────────────────────────────────────────────────────────────────

export interface WorkerAgentInput {
  rawText: string;
  base64Image?: string;
  imageMimeType?: string;
  pdfDataUrl?: string;
  /** Category from the Router — used to bias extraction heuristics. */
  category: DocumentCategory;
  /** Owner names for cross-checking issuer / recipient identification. */
  ownerNames?: string[];
}

// ─── Implementation ───────────────────────────────────────────────────────────

function buildWorkerUserMessage(input: WorkerAgentInput): string {
  const lines: string[] = [];

  // Category context — helps the model identify the right issuer/recipient.
  if (input.category === 'income') {
    lines.push(
      '## Document type: INCOME',
      'This business ISSUED this document to a client — it received payment.',
      'The issuerName is THIS business. The recipientName is the CLIENT.',
    );
  } else {
    lines.push(
      '## Document type: EXPENSE',
      'This business RECEIVED this document from a supplier — it made a payment.',
      'The issuerName is the SUPPLIER. The recipientName is this business.',
    );
  }

  if (input.ownerNames && input.ownerNames.length > 0) {
    lines.push(
      `Business owner / company name(s): ${input.ownerNames.join(', ')}`,
      'Use these names to distinguish issuer from recipient.',
    );
  }

  lines.push('');

  if (input.rawText.trim()) {
    lines.push('## Document text', input.rawText.slice(0, 6000), '');
  }

  lines.push(
    'Extract all financial fields from this document.',
    'Return JSON only. Use null for any field not found. Never guess amounts.',
  );

  return lines.join('\n');
}

function buildInlineParts(input: WorkerAgentInput) {
  const parts: Array<{ mimeType: string; data: string }> = [];

  if (input.pdfDataUrl?.trim()) {
    const match = input.pdfDataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      parts.push({ mimeType: 'application/pdf', data: match[2] });
    }
  } else if (input.base64Image?.trim() && input.imageMimeType) {
    parts.push({ mimeType: input.imageMimeType, data: input.base64Image });
  }

  return parts;
}

/**
 * Apply safe defaults to a partially-parsed Worker response.
 * This handles cases where the model omits optional fields.
 */
function applyDefaults(raw: Record<string, unknown>, category: DocumentCategory): ExtractedFinancialData {
  return {
    issuerName: typeof raw.issuerName === 'string' ? raw.issuerName || null : null,
    issuerTaxId: typeof raw.issuerTaxId === 'string' ? raw.issuerTaxId || null : null,
    recipientName: typeof raw.recipientName === 'string' ? raw.recipientName || null : null,
    recipientTaxId: typeof raw.recipientTaxId === 'string' ? raw.recipientTaxId || null : null,
    documentType:
      ['invoice', 'receipt', 'credit_note', 'other'].includes(String(raw.documentType))
        ? (raw.documentType as ExtractedFinancialData['documentType'])
        : 'other',
    invoiceNumber: typeof raw.invoiceNumber === 'string' ? raw.invoiceNumber || null : null,
    invoiceDate: typeof raw.invoiceDate === 'string' ? raw.invoiceDate || null : null,
    currency: typeof raw.currency === 'string' && raw.currency.trim() ? raw.currency.trim() : 'ILS',
    subtotal: typeof raw.subtotal === 'number' ? raw.subtotal : null,
    taxAmount: typeof raw.taxAmount === 'number' && raw.taxAmount >= 0 ? raw.taxAmount : null,
    totalAmount: typeof raw.totalAmount === 'number' ? raw.totalAmount : null,
    withholdingTax: typeof raw.withholdingTax === 'number' ? raw.withholdingTax : null,
    category: typeof raw.category === 'string' ? raw.category || null : null,
    serviceDescription: typeof raw.serviceDescription === 'string' ? raw.serviceDescription || null : null,
    extractionConfidence:
      typeof raw.extractionConfidence === 'number'
        ? Math.max(0, Math.min(1, raw.extractionConfidence))
        : 0.5,
  };
}

/**
 * Run the Worker Agent on a single document.
 *
 * @throws {Error} When the Gemini call fails and cannot be recovered.
 *   Unlike the Router, Worker errors propagate so the orchestrator can
 *   record a pipeline failure rather than silently persisting bad data.
 */
export async function runWorkerAgent(input: WorkerAgentInput): Promise<ExtractedFinancialData> {
  const mediaParts = buildInlineParts(input).map(p => ({
    media: {
      url: p.data.startsWith('data:') ? p.data : `data:${p.mimeType};base64,${p.data}`,
      contentType: p.mimeType
    }
  }));

  const { output } = await ai.generate({
    model: WORKER_MODEL,
    system: WORKER_SYSTEM_PROMPT,
    prompt: [
      { text: buildWorkerUserMessage(input) },
      ...mediaParts
    ],
    output: { schema: ExtractedFinancialDataSchema },
  });

  // Prefer the Zod-validated path; fall back to lenient extraction on schema mismatch.
  const parsed = ExtractedFinancialDataSchema.safeParse(output);
  if (parsed.success) {
    return {
      ...parsed.data,
      // issuerTaxId / recipientTaxId use .optional().default(null) in schema,
      // but the TS type requires explicit null — ensure presence.
      issuerTaxId: parsed.data.issuerTaxId ?? null,
      recipientName: parsed.data.recipientName ?? null,
      recipientTaxId: parsed.data.recipientTaxId ?? null,
      invoiceNumber: parsed.data.invoiceNumber ?? null,
      subtotal: parsed.data.subtotal ?? null,
      taxAmount: parsed.data.taxAmount ?? null,
      withholdingTax: parsed.data.withholdingTax ?? null,
      category: parsed.data.category ?? null,
      serviceDescription: parsed.data.serviceDescription ?? null,
    } as ExtractedFinancialData;
  }

  console.warn('[WorkerAgent] Zod validation failed, using lenient fallback:', parsed.error.flatten());
  return applyDefaults(output ?? {}, input.category);
}
