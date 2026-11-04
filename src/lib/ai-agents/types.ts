/**
 * Router-Worker-Critic Agent Types
 *
 * These types define the contract between the three pipeline stages:
 *
 *   RouterAgent  →  fast triage (Flash)
 *   WorkerAgent  →  deep extraction (Pro)
 *   CriticAgent  →  deterministic validation (TypeScript, no AI)
 *
 * Firestore field mapping:
 *   ExtractedFinancialData.issuerName    → Invoice.senderName  / Expense.description
 *   ExtractedFinancialData.issuerTaxId   → Invoice.senderTaxId / Expense.supplierTaxId
 *   ExtractedFinancialData.subtotal      → Invoice.amount       / Expense.amount
 *   ExtractedFinancialData.taxAmount     → Invoice.vat          / Expense.vat
 */

// ─── Shared primitives ────────────────────────────────────────────────────────

/** Income = the business received money.  Expense = the business paid money. */
export type DocumentCategory = 'income' | 'expense';

export type DocumentType = 'invoice' | 'receipt' | 'credit_note' | 'other';

/** ISO 4217 currency code string. */
export type CurrencyCode = string;

// ─── Router Agent ─────────────────────────────────────────────────────────────

/**
 * Output of the Router Agent (GEMINI_FLASH / Gemini 2.5 Flash).

 *
 * Triage only — the router never extracts financial amounts.
 * Its sole job is to decide:
 *   1. Is this a financial document at all?
 *   2. income vs expense?
 *   3. What kind of document?
 */
export interface RouterResponse {
  /** True when the document is a processable financial document. */
  isValid: boolean;

  /**
   * Income: the document was issued *to* the business (business received money).
   * Expense: the business issued or received a bill for something it paid.
   *
   * Must still be populated even when isValid=false (best-guess or 'expense' default).
   */
  category: DocumentCategory;

  /** Sub-type of financial document. */
  documentType: DocumentType;

  /**
   * Router's confidence in its own classification, 0–1.
   * Values below 0.5 trigger a logged warning but do not block the pipeline.
   */
  confidence: number;

  /**
   * Human-readable reason for rejection (only meaningful when isValid=false).
   * Examples: "Image is a photo of a person, not a document",
   *           "Document is in an unrecognised language with no financial figures".
   */
  rejectionReason?: string;
}

// ─── Worker Agent ─────────────────────────────────────────────────────────────

/**
 * Output of the Worker Agent (GEMINI_PRO / Gemini 2.5 Pro).

 *
 * Unified extraction result that maps to either an Invoice (income)
 * or an Expense record in Firestore. The orchestrator performs the
 * kind-specific field mapping before writing to Firestore.
 *
 * All monetary amounts are in the currency indicated by `currency`.
 * Null means "not found on the document" — never use 0 as a stand-in for null.
 */
export interface ExtractedFinancialData {
  // ── Party identification ────────────────────────────────────────────────────

  /**
   * The entity whose name/logo appears at the TOP of the document —
   * the one who issued / produced it.
   * Israeli invoices: typically the seller / service provider.
   */
  issuerName: string | null;

  /**
   * Tax / VAT registration number of the issuer.
   * Israeli format: 9-digit osek murshe number (מספר עוסק מורשה).
   * Null when not printed on the document.
   */
  issuerTaxId: string | null;

  /**
   * The entity addressed as the customer / bill-to party.
   * May be null when the document does not name a recipient.
   */
  recipientName: string | null;

  /** Tax ID of the recipient, if shown. */
  recipientTaxId: string | null;

  // ── Document metadata ───────────────────────────────────────────────────────

  documentType: DocumentType;

  /**
   * Invoice / receipt serial number as printed.
   * Null when missing or illegible (triggers needs_review).
   */
  invoiceNumber: string | null;

  /**
   * Issue date in ISO 8601 format: YYYY-MM-DD.
   * Null when not found.
   */
  invoiceDate: string | null;

  /**
   * ISO 4217 currency code (e.g. "ILS", "USD", "EUR").
   * Defaults to "ILS" for documents without an explicit currency indicator.
   */
  currency: CurrencyCode;

  // ── Financial amounts ───────────────────────────────────────────────────────

  /**
   * Pre-tax amount — "מחיר לפני מע"מ" or "net amount".
   * Null when the document only shows a total without a breakdown.
   */
  subtotal: number | null;

  /**
   * VAT amount — "מע"מ" or "tax".
   * Null when the document only shows a total without a breakdown.
   * Must be >= 0; use null, not 0, when absent.
   */
  taxAmount: number | null;

  /**
   * Grand total including VAT — "סה"כ לתשלום" / "total amount due".
   * This is the most important field; try hardest to extract this correctly.
   */
  totalAmount: number | null;

  /**
   * Withholding tax deducted at source — "ניכוי במקור".
   * Common in Israeli B2B payments. Null when not applicable.
   */
  withholdingTax: number | null;

  // ── Classification ──────────────────────────────────────────────────────────

  /**
   * Business expense/income category.
   * Examples: "consulting", "software", "office_supplies", "transport", "meals".
   * Null when unclear from document content.
   */
  category: string | null;

  /**
   * Short description of goods or services rendered.
   * Null when there is no clear description beyond a line-item list.
   */
  serviceDescription: string | null;

  // ── Extraction quality ──────────────────────────────────────────────────────

  /**
   * Worker's self-assessed confidence in extraction quality, 0–1.
   * 1.0 = every field is clearly legible and internally consistent.
   * < 0.6 triggers an additional quality-gate warning.
   */
  extractionConfidence: number;
}

// ─── Critic Agent ─────────────────────────────────────────────────────────────

/**
 * Codes for specific validation failures detected by the Critic.
 * These are deterministic checks — pure TypeScript math, no AI.
 */
export type CriticIssueCode =
  | 'TOTALS_MISMATCH'     // subtotal + taxAmount ≠ totalAmount (beyond tolerance)
  | 'INVALID_VAT_RATE'    // implied VAT rate outside valid band (e.g. < 12% or > 22% for ILS)
  | 'DATE_IN_FUTURE'      // invoiceDate is after today
  | 'DATE_TOO_OLD'        // invoiceDate is more than 7 years in the past
  | 'MISSING_ISSUER'      // issuerName is null
  | 'MISSING_TOTAL'       // totalAmount is null or <= 0
  | 'MISSING_DATE'        // invoiceDate is null
  | 'UNKNOWN_CURRENCY'    // currency not in the known-safe set
  | 'NEGATIVE_AMOUNT';    // any monetary field is negative (excluding withholdingTax)

/** A single validation failure from the Critic. */
export interface CriticIssue {
  code: CriticIssueCode;

  /** Which field on ExtractedFinancialData failed. */
  field: keyof ExtractedFinancialData;

  /** What value was expected or what rule was violated. */
  expected?: string;

  /** The actual value that triggered the failure. */
  actual?: string;

  /** Human-readable, English description for logging / correction prompts. */
  message: string;
}

/**
 * Verdict categories returned by the Critic:
 *
 * APPROVED    — all checks passed; data is ready for Firestore.
 * CORRECTABLE — one or more soft failures that a Flash self-correction pass can fix.
 * REJECTED    — hard failure (e.g. totalAmount missing); send to manual review queue.
 */
export type CriticVerdict = 'APPROVED' | 'CORRECTABLE' | 'REJECTED';

/** Full output of the Critic Agent. */
export interface CriticValidationResult {
  verdict: CriticVerdict;

  /** All issues found (empty when verdict === 'APPROVED'). */
  issues: CriticIssue[];

  /**
   * Correction prompt for the Flash self-correction call.
   * Only present when verdict === 'CORRECTABLE'.
   * Contains the specific failing fields and what the Critic expected,
   * so Flash only needs to fix those fields rather than re-run the full extraction.
   */
  correctionPrompt?: string;
}

// ─── Pipeline context ─────────────────────────────────────────────────────────

/**
 * Input handed to the orchestrator for a single document.
 * All AI agents receive only what they need from this context.
 */
export interface AgentPipelineInput {
  /** Raw OCR / extracted text from the document. */
  rawText: string;

  /** Base64-encoded image data (JPEG/PNG), if available for multimodal extraction. */
  base64Image?: string;
  imageMimeType?: string;

  /** Base64-encoded PDF data URL (data:application/pdf;base64,...), if a PDF was uploaded. */
  pdfDataUrl?: string;
  pdfFilename?: string;

  /** Business owner context — used by the Router to detect income vs expense. */
  ownerContext?: {
    /** Display names of the business owner (may have multiple for partnerships). */
    userNames: string[];
    /** Owner's own VAT/tax ID, if known. */
    ownerTaxId?: string;
  };

  /** User making the request. */
  userId: string;

  /** Hint from the UI: did the user say this is an expense, invoice, or unknown? */
  requestedKind?: 'invoice' | 'expense' | 'auto';
}

/**
 * Final output of the full Router-Worker-Critic pipeline.
 * Returned by the orchestrator to the API route.
 */
export interface AgentPipelineResult {
  /** Whether the document was processed successfully to the point of Firestore-readiness. */
  success: boolean;

  /** Router classification (always present). */
  router: RouterResponse;

  /**
   * Validated, Firestore-ready extraction result.
   * Null when success=false (router rejected or critic issued REJECTED verdict).
   */
  extracted: ExtractedFinancialData | null;

  /** Critic's final verdict and issue list. */
  critic: CriticValidationResult | null;

  /**
   * True when the Critic found correctable issues and the self-correction Flash
   * call was invoked at least once.
   */
  selfCorrectionUsed: boolean;

  /** Error message when success=false. */
  error?: string;
}
