/**
 * Canonical machine-readable review-reason codes.
 *
 * These codes travel in `reviewReasons` on invoices/expenses and in sync/DTO
 * payloads. They are part of the iOS contract: VEGA maps each code to Hebrew
 * copy in `DocumentReviewReason.swift` (unknown codes render as-is), and the
 * iOS deterministic validator (`DocumentReviewValidation.swift`) emits the
 * same codes for on-device checks. Keep the three in sync — see the
 * "Review reason codes" section of contracts/api-contract.md.
 *
 * Do not emit free-text sentences into `reviewReasons`; human copy belongs in
 * the client layer (localization) or `validationNotes`.
 */
export const REVIEW_REASON = {
  missingTotalAmount: 'missing_total_amount',
  missingInvoiceNumber: 'missing_invoice_number',
  /** No file checksum — the document bytes were never verified server-side. */
  missingSourceFile: 'missing_source_file',
  /** Neither supplier nor customer tax id present. */
  missingTaxId: 'missing_tax_id',
  vatTotalMismatch: 'vat_total_mismatch',
  personalExpense: 'personal_expense',
  uncertainClassification: 'uncertain_classification',
} as const;

export type ReviewReasonCode = (typeof REVIEW_REASON)[keyof typeof REVIEW_REASON];

/**
 * Legacy free-text sentences that older backend builds wrote into
 * `reviewReasons`. Used to translate stored data on read paths and to keep
 * dedup stable when a device re-pushes a record that still carries them.
 */
const LEGACY_SENTENCE_TO_CODE: Record<string, ReviewReasonCode> = {
  'Missing or zero totalAmount': REVIEW_REASON.missingTotalAmount,
  'Missing invoice number': REVIEW_REASON.missingInvoiceNumber,
  'No file checksum (unverified document)': REVIEW_REASON.missingSourceFile,
  'Missing counterparty tax ID': REVIEW_REASON.missingTaxId,
  'VAT amount does not match subtotal and total': REVIEW_REASON.vatTotalMismatch,
  'Marked personal/non-business': REVIEW_REASON.personalExpense,
  'Unknown income/expense classification': REVIEW_REASON.uncertainClassification,
};

/** Maps a stored reason to its canonical code; unknown values pass through. */
export function canonicalReviewReason(reason: string): string {
  return LEGACY_SENTENCE_TO_CODE[reason] ?? reason;
}
