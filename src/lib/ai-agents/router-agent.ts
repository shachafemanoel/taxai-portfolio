/**
 * Router Agent — fast document triage (gemini-1.5-flash)
 *
 * Responsibilities:
 *   1. Decide whether the document is a processable financial document.
 *   2. Classify it as income or expense.
 *   3. Identify the document sub-type (invoice / receipt / credit_note / other).
 *
 * The Router never extracts amounts, dates, or party details.
 * That is the Worker's job and only happens when isValid=true.
 *
 * Speed is the priority — Flash runs in ~1-2 s for text-only, ~3-5 s multimodal.
 */

import { ai, GEMINI_FLASH } from '@/lib/ai/genkit';
import { ROUTER_RESPONSE_SCHEMA, RouterResponseSchema } from './schemas';
import type { RouterResponse, DocumentCategory } from './types';

// ─── Model ────────────────────────────────────────────────────────────────────

/** Allow override via env for testing with Gemini API access levels. */
const ROUTER_MODEL =
  process.env.AGENT_ROUTER_MODEL?.trim() || GEMINI_FLASH;

// ─── System prompt ────────────────────────────────────────────────────────────
//
// Deliberately minimal — the router is a classifier, not an extractor.
// No financial rules, no amount formats. Just: valid? income or expense? type?

const ROUTER_SYSTEM_PROMPT = `
You are a financial document triage specialist. Your ONLY job is to classify documents.

## Your task
Look at the document and answer three questions:
1. Is this a financial document (invoice, receipt, credit note)?
2. Is it an INCOME document (the business received money) or an EXPENSE (the business paid money)?
3. What sub-type is it?

## Income vs Expense rules
- INCOME: the document was issued BY this business TO a client. The business is the ISSUER (top/logo).
  Examples: tax invoice the freelancer sent to a client, payment receipt from a customer.
- EXPENSE: the business received this document FROM a supplier. The business is the RECIPIENT.
  Examples: supplier invoice for software, receipt from a coffee shop, utility bill.

## When to mark isValid=false
Only reject documents that are clearly NOT financial:
- Personal photos, selfies, screenshots of unrelated content
- Contracts, agreements, ID cards, passports
- Documents with zero monetary figures and no invoice/receipt language
Do NOT reject a document just because it is blurry or partially legible.

## Israeli context
- Many documents are in Hebrew (RTL). "חשבונית מס" = tax invoice, "קבלה" = receipt.
- "ח.פ." or "עוסק מורשה" = business tax ID — indicates a formal Israeli business document.
- If the business owner name hint is provided, use it to decide income vs expense:
  if the issuer matches the owner → income; if the recipient matches the owner → expense.

## Output format
Return valid JSON only. No markdown, no explanation.
`.trim();

// ─── Input ────────────────────────────────────────────────────────────────────

export interface RouterAgentInput {
  rawText: string;
  base64Image?: string;
  imageMimeType?: string;
  pdfDataUrl?: string;
  /** Owner display name(s) to help classify income vs expense. */
  ownerNames?: string[];
}

// ─── Implementation ───────────────────────────────────────────────────────────

function buildRouterUserMessage(input: RouterAgentInput): string {
  const lines: string[] = [];

  if (input.ownerNames && input.ownerNames.length > 0) {
    lines.push(
      `Business owner / issuer name(s): ${input.ownerNames.join(', ')}`,
      'Use these names to determine income vs expense.',
      '',
    );
  }

  if (input.rawText.trim()) {
    lines.push('## Document text (OCR output)', input.rawText.slice(0, 4000), '');
  }

  lines.push('Classify this document. Return JSON only.');
  return lines.join('\n');
}

function buildInlineParts(input: RouterAgentInput) {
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
 * Default RouterResponse returned on unrecoverable errors.
 * Marks the document as invalid so the orchestrator skips the Worker.
 */
function errorFallback(reason: string): RouterResponse {
  return {
    isValid: false,
    category: 'expense' as DocumentCategory,
    documentType: 'other',
    confidence: 0,
    rejectionReason: `Router error: ${reason}`,
  };
}

/**
 * Run the Router Agent on a single document.
 *
 * @throws Never — all errors are caught and returned as isValid=false.
 */
export async function runRouterAgent(input: RouterAgentInput): Promise<RouterResponse> {
  try {
    const mediaParts = buildInlineParts(input).map(p => ({
      media: {
        url: p.data.startsWith('data:') ? p.data : `data:${p.mimeType};base64,${p.data}`,
        contentType: p.mimeType
      }
    }));

    const { output } = await ai.generate({
      model: ROUTER_MODEL,
      system: ROUTER_SYSTEM_PROMPT,
      prompt: [
        { text: buildRouterUserMessage(input) },
        ...mediaParts
      ],
      output: { schema: RouterResponseSchema },
    });

    const parsed = RouterResponseSchema.safeParse(output);
    if (!parsed.success) {
      console.warn('[RouterAgent] Schema validation failed:', parsed.error.flatten());
      const fallbackOutput = (output ?? {}) as Record<string, unknown>;
      const isValid = fallbackOutput.isValid === true || (typeof fallbackOutput.isValid === 'boolean' && fallbackOutput.isValid);
      const category = fallbackOutput.category === 'income' ? 'income' : ('expense' as DocumentCategory);
      const documentType =
        ['invoice', 'receipt', 'credit_note', 'other'].includes(String(fallbackOutput.documentType))
          ? (fallbackOutput.documentType as RouterResponse['documentType'])
          : 'other';
      return {
        isValid: isValid as boolean,
        category,
        documentType,
        confidence: typeof fallbackOutput.confidence === 'number' ? fallbackOutput.confidence : 0.5,
        rejectionReason: typeof fallbackOutput.rejectionReason === 'string' ? fallbackOutput.rejectionReason : undefined,
      };
    }

    return parsed.data as RouterResponse;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[RouterAgent] Fatal error:', msg);
    return errorFallback(msg.slice(0, 200));
  }
}
