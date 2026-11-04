/**
 * Router-Worker-Critic Orchestrator
 *
 * Wires the three agents into a single pipeline call:
 *
 *   1. RouterAgent  (Flash) — triage: valid? income or expense?
 *   2. WorkerAgent  (Pro)   — deep extraction of all financial fields
 *   3. CriticAgent  (TS)    — deterministic math + business-rule validation
 *   4. Self-correction      — one targeted Flash call when Critic says CORRECTABLE
 *   5. Re-validation        — Critic runs again on corrected data
 *
 * The orchestrator also provides mapExtractedToFirestore(), which converts
 * the validated ExtractedFinancialData into the exact payload shape expected
 * by createInvoiceFirebase() / createExpenseFirebase() in app-data.ts.
 */

import { runRouterAgent } from './router-agent';
import { runWorkerAgent } from './worker-agent';
import { runCriticAgent, applyCorrectionPatch } from './critic-agent';
import { ai } from '@/lib/ai/genkit';
import { gemini20Flash } from '@genkit-ai/googleai';
import { CORRECTION_RESPONSE_SCHEMA, CorrectionResponseSchema } from './schemas';
import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';
import type {
  AgentPipelineInput,
  AgentPipelineResult,
  CriticVerdict,
  DocumentCategory,
  ExtractedFinancialData,
} from './types';

// ─── Self-correction agent (Flash, inline — not a standalone file) ─────────────

/**
 * Flash model used for the self-correction pass.
 * Intentionally the same model as the Router (fast + cheap).
 */
const CORRECTION_MODEL = process.env.AGENT_ROUTER_MODEL?.trim() || 'googleai/gemini-2.0-flash';

/**
 * Run one targeted self-correction call.
 *
 * Sends only the failing fields (from critic.correctionPrompt) alongside
 * the original document so Flash can fix just those fields without
 * re-running the full Pro extraction.
 *
 * Returns a partial patch object; never throws — a failed correction
 * returns an empty patch (original data survives unchanged).
 */
async function runSelfCorrection(
  correctionPrompt: string,
  input: AgentPipelineInput,
): Promise<Partial<ExtractedFinancialData>> {
  const userText = [
    correctionPrompt,
    '',
    '## Original document text (first 4 000 chars)',
    input.rawText.slice(0, 4000),
    '',
    'Return JSON with ONLY the corrected fields. No explanation.',
  ].join('\n');

  const inlineParts: Array<{ mimeType: string; data: string }> = [];
  if (input.pdfDataUrl?.trim()) {
    const match = input.pdfDataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (match) inlineParts.push({ mimeType: 'application/pdf', data: match[2] });
  } else if (input.base64Image?.trim() && input.imageMimeType) {
    inlineParts.push({ mimeType: input.imageMimeType, data: input.base64Image });
  }

  try {
    const mediaParts = inlineParts.map(p => ({
      media: {
        url: p.data.startsWith('data:') ? p.data : `data:${p.mimeType};base64,${p.data}`,
        contentType: p.mimeType
      }
    }));
    
    const { output } = await ai.generate({
      model: CORRECTION_MODEL,
      system: 'You are a financial data correction specialist. Return JSON with ONLY the corrected fields.',
      prompt: [
        { text: userText },
        ...mediaParts,
      ],
      output: { schema: CorrectionResponseSchema },
    });

    const parsed = CorrectionResponseSchema.safeParse(output);

    if (!parsed.success) {
      console.warn('[SelfCorrection] Schema mismatch — skipping patch:', parsed.error.flatten());
      return {};
    }
    return parsed.data as Partial<ExtractedFinancialData>;
  } catch (err) {
    console.error('[SelfCorrection] Call failed:', err instanceof Error ? err.message : err);
    return {};
  }
}

// ─── Firestore payload mapper ──────────────────────────────────────────────────

/**
 * File reference from the existing StorageService — passed through so the
 * orchestrator can embed it in the Firestore payload without importing
 * the full pipeline infrastructure.
 */
export interface StoredFileRef {
  storageRef: string | null;
  sourceFileUrl: string | null;
}

/**
 * AI status values recognised by computeNeedsReview() in app-data.ts:
 *   PROCESSED   → needsReview = false  (pipeline fully approved)
 *   FLAGGED     → needsReview = true   (correctable issues remain)
 *   MANUAL_REVIEW → needsReview = true (hard failure, stored by caller)
 */
function toAiStatus(verdict: CriticVerdict): string {
  if (verdict === 'APPROVED') return 'PROCESSED';
  if (verdict === 'CORRECTABLE') return 'FLAGGED';
  return 'MANUAL_REVIEW';
}

/**
 * Convert the validated ExtractedFinancialData into the exact payload shape
 * expected by createInvoiceFirebase() (income) or createExpenseFirebase() (expense).
 *
 * Applies normalizeIsraeliVatLine() as a final sanity pass on ILS documents
 * so the stored amounts are always internally consistent, even if the model
 * returned a correct total but slightly off breakdown.
 */
export function mapExtractedToFirestore(params: {
  extracted: ExtractedFinancialData;
  category: DocumentCategory;
  criticVerdict: CriticVerdict;
  storedFile?: StoredFileRef | null;
  rawText?: string;
}): Record<string, unknown> {
  const { extracted, category, criticVerdict, storedFile, rawText } = params;

  // ── Amount normalisation ───────────────────────────────────────────────────
  const currency = (extracted.currency || 'ILS').toUpperCase();
  let amount = extracted.subtotal ?? 0;
  let vat = extracted.taxAmount ?? 0;
  let totalAmount = extracted.totalAmount ?? 0;

  if (currency === 'ILS' || currency === 'NIS') {
    const normalized = normalizeIsraeliVatLine({ amount, vat, totalAmount, currency: 'ILS' });
    amount = normalized.amount;
    vat = normalized.vat;
    totalAmount = normalized.totalAmount;
  }

  // ── Date ──────────────────────────────────────────────────────────────────
  // Safety: ensure extracted.invoiceDate is valid ISO string before creating Date
  let invoiceDate: Date;
  if (extracted.invoiceDate && /^\d{4}-\d{2}-\d{2}$/.test(extracted.invoiceDate)) {
    invoiceDate = new Date(extracted.invoiceDate);
    // If invalid Date object created despite regex, fallback
    if (isNaN(invoiceDate.getTime())) invoiceDate = new Date();
  } else {
    invoiceDate = new Date();
  }
  const period = invoiceDate.toISOString().slice(0, 7);

  const storageRef = storedFile?.storageRef ?? null;
  const sourceFileUrl = storedFile?.sourceFileUrl ?? null;
  const aiStatus = toAiStatus(criticVerdict);
  const contentRaw = rawText ?? '';

  // ── Income → Invoice ──────────────────────────────────────────────────────
  if (category === 'income') {
    return {
      senderName: extracted.issuerName || 'לא ידוע',
      senderEmail: '',
      senderTaxId: extracted.issuerTaxId || null,
      amount,
      vat,
      totalAmount,
      withholdingTax: extracted.withholdingTax ?? null,
      date: invoiceDate,
      period,
      invoiceNumber: extracted.invoiceNumber || null,
      currency: extracted.currency || 'ILS',
      category: extracted.category || null,
      driveFileId: storageRef,
      driveFileUrl: sourceFileUrl,
      aiStatus,
      contentRaw,
      isRegularSender: false,
    };
  }

  // ── Expense → Expense ──────────────────────────────────────────────────────
  return {
    description: extracted.issuerName || 'הוצאה מצולמת',
    supplierTaxId: extracted.issuerTaxId || null,
    amount,
    vat,
    totalAmount,
    withholdingTax: extracted.withholdingTax ?? null,
    date: invoiceDate,
    period,
    invoiceNumber: extracted.invoiceNumber || null,
    currency: extracted.currency || 'ILS',
    category: extracted.category || null,
    imageUrl: sourceFileUrl,
    driveFileId: storageRef,
    aiStatus,
    contentRaw,
  };
}

// ─── Main orchestrator ────────────────────────────────────────────────────────

/**
 * Process a single financial document through the full Router-Worker-Critic pipeline.
 *
 * Never throws — all failures are captured in AgentPipelineResult.success + error.
 *
 * Call mapExtractedToFirestore() on the result before writing to Firestore:
 *
 *   const result = await processFinancialDocument(input);
 *   if (!result.success || !result.extracted) { ... }
 *   const payload = mapExtractedToFirestore({
 *     extracted: result.extracted,
 *     category: result.router.category,
 *     criticVerdict: result.critic!.verdict,
 *     storedFile,
 *     rawText: input.rawText,
 *   });
 *   await createInvoiceFirebase(userId, payload);
 */
export async function processFinancialDocument(
  input: AgentPipelineInput,
): Promise<AgentPipelineResult> {
  let selfCorrectionUsed = false;

  // ── Stage 1: Route ─────────────────────────────────────────────────────────
  const router = await runRouterAgent({
    rawText: input.rawText,
    base64Image: input.base64Image,
    imageMimeType: input.imageMimeType,
    pdfDataUrl: input.pdfDataUrl,
    ownerNames: input.ownerContext?.userNames,
  });

  if (!router.isValid) {
    return {
      success: false,
      router,
      extracted: null,
      critic: null,
      selfCorrectionUsed: false,
      error: router.rejectionReason || 'Document rejected by Router Agent',
    };
  }

  // ── Stage 2: Extract ───────────────────────────────────────────────────────
  let extracted: ExtractedFinancialData;
  try {
    extracted = await runWorkerAgent({
      rawText: input.rawText,
      base64Image: input.base64Image,
      imageMimeType: input.imageMimeType,
      pdfDataUrl: input.pdfDataUrl,
      category: router.category,
      ownerNames: input.ownerContext?.userNames,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Orchestrator] Worker Agent failed:', msg);
    return {
      success: false,
      router,
      extracted: null,
      critic: null,
      selfCorrectionUsed: false,
      error: `Extraction failed: ${msg.slice(0, 300)}`,
    };
  }

  // ── Stage 3: Validate ──────────────────────────────────────────────────────
  let critic = runCriticAgent(extracted);

  // ── Stage 4: Self-correction (one pass, only if CORRECTABLE) ───────────────
  if (critic.verdict === 'CORRECTABLE' && critic.correctionPrompt) {
    selfCorrectionUsed = true;
    console.info(
      '[Orchestrator] Critic found correctable issues:',
      critic.issues.map((i) => i.code).join(', '),
      '— running self-correction pass',
    );

    const patch = await runSelfCorrection(critic.correctionPrompt, input);
    const patched = applyCorrectionPatch(extracted, patch);

    // ── Stage 5: Re-validate after correction ──────────────────────────────
    const rerunCritic = runCriticAgent(patched);

    if (rerunCritic.verdict === 'APPROVED' || rerunCritic.verdict === 'CORRECTABLE') {
      // Accept the corrected data regardless of whether all soft issues cleared.
      // CORRECTABLE after correction → saved as FLAGGED → goes to review queue.
      extracted = patched;
      critic = rerunCritic;
    } else {
      // Correction made things worse or hit a new hard block — keep original.
      console.warn(
        '[Orchestrator] Self-correction produced REJECTED verdict; reverting to pre-correction data.',
        rerunCritic.issues.map((i) => i.code),
      );
      // critic stays as the original CORRECTABLE result; we save with FLAGGED status.
    }
  }

  // ── Stage 6: Final verdict ─────────────────────────────────────────────────
  if (critic.verdict === 'REJECTED') {
    return {
      success: false,
      router,
      extracted,
      critic,
      selfCorrectionUsed,
      error: critic.issues.map((i) => i.message).join(' | '),
    };
  }

  return {
    success: true,
    router,
    extracted,
    critic,
    selfCorrectionUsed,
  };
}
