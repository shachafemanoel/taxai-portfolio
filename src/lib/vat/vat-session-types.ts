/**
 * VAT Session (Form 874) Types
 *
 * Represents a live-updating bi-monthly (or monthly) VAT worktree.
 * Firestore document: users/{userId}/vatSessions/{periodId}
 * where periodId = period.replaceAll('/', '_') — slashes are not allowed in Firestore document IDs.
 */

export interface VatSession {
  /**
   * Display period string — may contain '/'.
   * e.g. "2026-01/2026-02" for bimonthly, "2026-01" for monthly.
   * The Firestore document ID is the safe variant: "2026-01_2026-02".
   */
  period: string;
  userId: string;

  /** Total income subject to VAT (inclusive of VAT) (Form 874: הכנסות חייבות) */
  totalIncome: number;
  /** Total VAT collected from income (Form 874: מס עסקאות) */
  totalOutputVat: number;
  /** Total deductible VAT from expenses (Form 874: מס תשומות) */
  totalInputVat: number;
  /** Final amount to pay (Output - Input). Negative means refund. (Form 874: סכום לתשלום) */
  netVatToPay: number;
  /** Total tax withheld at source (ניכוי מס במקור) tracked during this session */
  totalWithholdingTax: number;

  /** Zero-rated or exempt income (Form 874: עסקאות פטורות) */
  exemptIncome: number;

  /** Total gross amount of expense documents in period */
  totalExpenses: number;

  /** Number of income transactions included in clean totals */
  incomeCount: number;
  /** Number of expense transactions included in clean totals */
  expenseCount: number;
  /** Number of records skipped because needsReview === true */
  reviewCount: number;

  createdAt: string;
  updatedAt: string;
}

/**
 * Request payload for recalculating a VAT session
 */
export interface RecalculateVatSessionRequest {
  period: string;
}

/**
 * A single clean transaction in a mobile VAT session response.
 * Field names match iOS VatSessionTransactionDTO CodingKeys exactly.
 * All amounts are in ILS.
 */
export interface MobileVatTransaction {
  id: string;
  transaction_type: 'incoming' | 'outgoing';
  supplier_name: string | null;
  issue_date: string | null;
  total_amount_ils: number | null;
  vat_amount_ils: number | null;
  document_type: string | null;
  allocation_number: string | null;
  storage_url: string | null;
  storage_path: string | null;
  currency: string | null;
  exchange_rate: number | null;
  original_amount: number | null;
  withholding_tax: number | null;
  vat_exempt_supplier: boolean | null;
  needs_review: boolean;
  review_reasons: string[] | null;
  status: string | null;
  /** Actual deductible VAT in ILS after applying per-business deduction ratios (expenses only). */
  deductible_vat_ils: number | null;
  /** VAT claim eligibility per expense-vat-assessment: 'claimable' | 'needs_review' | 'not_claimable' (expenses only). */
  claim_eligibility: string | null;
}

/**
 * A warning for a record excluded from clean VAT totals.
 * Field names match iOS VatSessionWarningDTO CodingKeys exactly.
 */
export interface MobileVatWarning {
  id: string;
  document_id: string | null;
  document_title: string | null;
  supplier_name: string | null;
  reason: string;
  amount_ils: number | null;
  issue_date: string | null;
  transaction_type: string | null;
  status: string | null;
  review_reasons: string[] | null;
}

/**
 * Mobile API representation — field names match the iOS VatSessionDTO CodingKeys exactly.
 * All amounts are in ILS.
 * transactions and warnings are populated during recalculate and cached in Firestore.
 * Both lists are limited to 100 items; totals always reflect ALL records.
 */
export interface MobileVatSession {
  period: string;
  period_start: string;
  period_end: string;
  income_total_ils: number;
  expense_total_ils: number;
  output_vat_ils: number;
  input_vat_ils: number;
  net_vat_payable_ils: number;
  withholding_tax_ils: number;
  transaction_count: number;
  review_count: number;
  last_calculated_at: string;
  transactions: MobileVatTransaction[] | null;
  warnings: MobileVatWarning[] | null;
}
