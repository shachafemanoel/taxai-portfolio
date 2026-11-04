import { users } from '@/lib/firebase/shared';
import { coerceStoredExpenseVatAssessment } from './expense-vat-assessment';
import { periodToDateRange } from './normalize-vat-amounts';
import type { VatSession, MobileVatSession, MobileVatTransaction, MobileVatWarning } from './vat-session-types';
import { Timestamp } from 'firebase-admin/firestore';

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Converts a display period string to a Firestore-safe document ID.
 * Firestore treats '/' as a path separator and rejects it in document IDs.
 *
 * "2026-01/2026-02"  →  "2026-01_2026-02"
 * "2026-01"          →  "2026-01"
 */
export function periodToFirestoreId(period: string): string {
  return period.replaceAll('/', '_');
}

/**
 * Converts a Firestore-safe period ID back to the display period string.
 *
 * "2026-01_2026-02"  →  "2026-01/2026-02"
 */
export function firestoreIdToPeriod(id: string): string {
  return id.replaceAll('_', '/');
}

/**
 * Converts the iOS bimonthly period format ("YYYY-MM/YYYY-MM") to the internal
 * format expected by periodToDateRange ("YYYY-MM-MM" i.e. year-startMonth-endMonth).
 *
 * "2026-01/2026-02"  →  "2026-1-2"
 * "2026-01"          →  "2026-01"   (monthly, unchanged)
 */
function normalizePeriodForDateRange(period: string): string {
  const match = period.match(/^(\d{4})-(\d{2})\/(\d{4})-(\d{2})$/);
  if (match) {
    const [, startYear, startMonth, , endMonth] = match;
    return `${startYear}-${parseInt(startMonth)}-${parseInt(endMonth)}`;
  }
  return period;
}

/**
 * Derives ISO date strings for the first day of the start month
 * and the last day of the end month from a display period string.
 */
function periodBounds(period: string): { start: string; end: string } {
  const bimonthly = period.match(/^(\d{4})-(\d{2})\/(\d{4})-(\d{2})$/);
  if (bimonthly) {
    const [, sy, sm, ey, em] = bimonthly;
    const endMonth = parseInt(em);
    const endYear = parseInt(ey);
    const lastDay = new Date(endYear, endMonth, 0).getDate(); // day 0 of next month = last day
    return {
      start: `${sy}-${sm}-01`,
      end: `${ey}-${em}-${String(lastDay).padStart(2, '0')}`,
    };
  }
  const monthly = period.match(/^(\d{4})-(\d{2})$/);
  if (monthly) {
    const [, y, m] = monthly;
    const lastDay = new Date(parseInt(y), parseInt(m), 0).getDate();
    return { start: `${y}-${m}-01`, end: `${y}-${m}-${String(lastDay).padStart(2, '0')}` };
  }
  return { start: period, end: period };
}

/** Maximum number of transactions / warnings stored and returned per session. */
const MOBILE_LIST_LIMIT = 100;

/**
 * Determines whether a Firestore record date field can be converted to an ISO date string.
 */
function firestoreDateToIso(value: unknown): string | null {
  if (!value) return null;
  // Firestore Timestamp object
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    return ((value as { toDate: () => Date }).toDate()).toISOString().slice(0, 10);
  }
  // Already a string
  if (typeof value === 'string') return value.slice(0, 10);
  // JS Date
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return null;
}

/**
 * Builds a MobileVatTransaction from a clean (included in totals) invoice document.
 */
function invoiceToTransaction(id: string, data: Record<string, unknown>): MobileVatTransaction {
  let totalAmount: number | null = data.totalAmount != null ? Number(data.totalAmount) : null;
  let vat: number | null = data.vat != null ? Number(data.vat) : null;
  let wht: number | null = data.withholdingTax != null ? Number(data.withholdingTax) : null;

  if (data.documentType === 'credit_note') {
    if (totalAmount != null) totalAmount = -Math.abs(totalAmount);
    if (vat != null) vat = -Math.abs(vat);
    if (wht != null) wht = -Math.abs(wht);
  }

  return {
    id,
    transaction_type: 'incoming',
    supplier_name: typeof data.customerName === 'string' ? data.customerName : null,
    issue_date: firestoreDateToIso(data.date),
    total_amount_ils: totalAmount,
    vat_amount_ils: vat,
    document_type: typeof data.documentType === 'string' ? data.documentType : null,
    allocation_number: typeof data.allocationNumber === 'string' ? data.allocationNumber : null,
    storage_url: typeof data.storageUrl === 'string' ? data.storageUrl : null,
    storage_path: typeof data.storagePath === 'string' ? data.storagePath : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
    exchange_rate: data.exchangeRate != null ? Number(data.exchangeRate) : null,
    original_amount: data.originalAmount != null ? Number(data.originalAmount) : null,
    withholding_tax: wht,
    vat_exempt_supplier: null,
    needs_review: false,
    review_reasons: Array.isArray(data.reviewReasons) ? (data.reviewReasons as string[]) : null,
    status: typeof data.status === 'string' ? data.status : null,
    deductible_vat_ils: null,
    claim_eligibility: null,
  };
}

/**
 * Builds a MobileVatTransaction from a clean (included in totals) expense document.
 */
function expenseToTransaction(id: string, data: Record<string, unknown>): MobileVatTransaction {
  const totalAmount = data.totalAmount != null ? Number(data.totalAmount) : null;
  const vat = data.vat != null ? Number(data.vat) : null;
  const assessment = coerceStoredExpenseVatAssessment(data);

  return {
    id,
    transaction_type: 'outgoing',
    supplier_name: typeof data.supplierName === 'string' ? data.supplierName : null,
    issue_date: firestoreDateToIso(data.date),
    total_amount_ils: totalAmount,
    vat_amount_ils: vat,
    document_type: typeof data.documentType === 'string' ? data.documentType : null,
    allocation_number: typeof data.allocationNumber === 'string' ? data.allocationNumber : null,
    storage_url: typeof data.storageUrl === 'string' ? data.storageUrl : null,
    storage_path: typeof data.storagePath === 'string' ? data.storagePath : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
    exchange_rate: data.exchangeRate != null ? Number(data.exchangeRate) : null,
    original_amount: data.originalAmount != null ? Number(data.originalAmount) : null,
    withholding_tax: null,
    vat_exempt_supplier: data.vatExemptSupplier === true ? true : null,
    needs_review: false,
    review_reasons: Array.isArray(data.reviewReasons) ? (data.reviewReasons as string[]) : null,
    status: typeof data.status === 'string' ? data.status : null,
    deductible_vat_ils: assessment.deductibleVat > 0 ? roundMoney(assessment.deductibleVat) : null,
    claim_eligibility: assessment.claimEligibility,
  };
}

/**
 * Builds a MobileVatWarning from an excluded record.
 * `primaryReason` is the reason for exclusion (e.g. 'needs_review', 'REJECTED').
 */
function buildWarning(
  id: string,
  data: Record<string, unknown>,
  primaryReason: string,
  transactionType: 'incoming' | 'outgoing',
): MobileVatWarning {
  const supplierField = transactionType === 'incoming' ? data.customerName : data.supplierName;
  return {
    id,
    document_id: typeof data.documentId === 'string' ? data.documentId : null,
    document_title: typeof data.description === 'string' ? data.description
      : typeof data.supplierName === 'string' ? data.supplierName
      : typeof data.customerName === 'string' ? data.customerName
      : null,
    supplier_name: typeof supplierField === 'string' ? supplierField : null,
    reason: primaryReason,
    amount_ils: data.totalAmount != null ? Number(data.totalAmount) : null,
    issue_date: firestoreDateToIso(data.date),
    transaction_type: transactionType,
    status: typeof data.status === 'string' ? data.status : null,
    review_reasons: Array.isArray(data.reviewReasons) ? (data.reviewReasons as string[]) : null,
  };
}

/**
 * Recalculates the VAT session (Form 874) for a given period.
 * `period` may be in iOS format ("2026-01/2026-02") or internal format ("2026-01-02").
 * The Firestore document is stored with a slash-free ID ("2026-01_2026-02").
 *
 * Transactions and warnings arrays (up to MOBILE_LIST_LIMIT each) are built here
 * using the SAME eligibility predicate as the totals, then stored in the Firestore
 * cache so the GET endpoint can return them without re-fetching raw records.
 * Summary totals are ALWAYS calculated over ALL records (no limit applied).
 */
export async function recalculateVatSession(userId: string, period: string): Promise<VatSession & { transactions: MobileVatTransaction[]; warnings: MobileVatWarning[] }> {
  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');

  const periodForCalc = normalizePeriodForDateRange(period);
  const { gte, lt } = periodToDateRange(periodForCalc);

  const startTs = Timestamp.fromDate(gte);
  const endTs = Timestamp.fromDate(lt);

  // 1. Fetch Invoices (Income)
  const invoicesSnap = await u.collection('invoices')
    .where('date', '>=', startTs)
    .where('date', '<', endTs)
    .get();

  let totalIncome = 0;
  let totalOutputVat = 0;
  let exemptIncome = 0;
  let totalWithholdingTax = 0;
  let incomeCount = 0;
  let reviewCount = 0;

  const transactions: MobileVatTransaction[] = [];
  const warnings: MobileVatWarning[] = [];

  for (const doc of invoicesSnap.docs) {
    const data = doc.data() as Record<string, unknown>;

    if (data.isDeleted === true) continue;

    // --- Excluded records → warnings ---
    if (data.needsReview === true) {
      reviewCount++;
      if (warnings.length < MOBILE_LIST_LIMIT) {
        warnings.push(buildWarning(doc.id, data, 'needs_review', 'incoming'));
      }
      continue;
    }
    if (
      data.status === 'REJECTED' ||
      data.status === 'DUPLICATE' ||
      data.status === 'PERSONAL' ||
      data.status === 'NOT_TAX_RELEVANT' ||
      data.notTaxRelevant === true
    ) {
      const reason = typeof data.status === 'string' ? data.status.toLowerCase() : 'not_tax_relevant';
      if (warnings.length < MOBILE_LIST_LIMIT) {
        warnings.push(buildWarning(doc.id, data, reason, 'incoming'));
      }
      continue;
    }

    // --- Clean record → totals + transactions ---
    let totalAmount = Number(data.totalAmount || 0);
    let vat = Number(data.vat || 0);
    let wht = Number(data.withholdingTax || 0);

    if (data.documentType === 'credit_note') {
      totalAmount = -Math.abs(totalAmount);
      vat = -Math.abs(vat);
      wht = -Math.abs(wht);
    }

    totalIncome += totalAmount;
    totalOutputVat += vat;
    totalWithholdingTax += wht;
    incomeCount++;

    if (vat === 0) {
      exemptIncome += totalAmount;
    }

    if (transactions.length < MOBILE_LIST_LIMIT) {
      transactions.push(invoiceToTransaction(doc.id, data));
    }
  }

  // 2. Fetch Expenses (Input VAT)
  const expensesSnap = await u.collection('expenses')
    .where('date', '>=', startTs)
    .where('date', '<', endTs)
    .get();

  let totalInputVat = 0;
  let totalExpenses = 0;
  let expenseCount = 0;

  for (const doc of expensesSnap.docs) {
    const data = doc.data() as Record<string, unknown>;

    if (data.isDeleted === true) continue;

    // --- Excluded records → warnings ---
    if (data.needsReview === true) {
      reviewCount++;
      if (warnings.length < MOBILE_LIST_LIMIT) {
        warnings.push(buildWarning(doc.id, data, 'needs_review', 'outgoing'));
      }
      continue;
    }
    if (
      data.status === 'REJECTED' ||
      data.status === 'DUPLICATE' ||
      data.status === 'PERSONAL' ||
      data.status === 'NOT_TAX_RELEVANT' ||
      data.notTaxRelevant === true
    ) {
      const reason = typeof data.status === 'string' ? data.status.toLowerCase() : 'not_tax_relevant';
      if (warnings.length < MOBILE_LIST_LIMIT) {
        warnings.push(buildWarning(doc.id, data, reason, 'outgoing'));
      }
      continue;
    }

    // --- Clean record → totals + transactions ---
    const assessment = coerceStoredExpenseVatAssessment(data as any);

    if (assessment.claimEligibility === 'claimable') {
      totalInputVat += assessment.deductibleVat;
    }

    totalExpenses += Number(data.totalAmount || 0);
    expenseCount++;

    if (transactions.length < MOBILE_LIST_LIMIT) {
      transactions.push(expenseToTransaction(doc.id, data));
    }
  }

  totalIncome = roundMoney(totalIncome);
  totalOutputVat = roundMoney(totalOutputVat);
  totalInputVat = roundMoney(totalInputVat);
  exemptIncome = roundMoney(exemptIncome);
  totalWithholdingTax = roundMoney(totalWithholdingTax);
  totalExpenses = roundMoney(totalExpenses);

  const netVatToPay = roundMoney(totalOutputVat - totalInputVat);
  const now = new Date().toISOString();

  const vatSession: VatSession = {
    period,
    userId,
    totalIncome,
    totalOutputVat,
    totalInputVat,
    netVatToPay,
    totalWithholdingTax,
    exemptIncome,
    totalExpenses,
    incomeCount,
    expenseCount,
    reviewCount,
    createdAt: now,
    updatedAt: now,
  };

  // Use slash-free ID to avoid Firestore path separator error.
  const sessionId = periodToFirestoreId(period);
  const sessionRef = u.collection('vatSessions').doc(sessionId);
  const existing = await sessionRef.get();

  // Store transactions and warnings in the cache so GET can return them without
  // re-fetching raw records. These are display-only snapshots; totals are source of truth.
  const cachePayload = { ...vatSession, transactions, warnings, updatedAt: now };

  if (existing.exists) {
    const existingData = existing.data();
    vatSession.createdAt = existingData?.createdAt || now;
    cachePayload.createdAt = vatSession.createdAt;
    await sessionRef.update(cachePayload);
  } else {
    await sessionRef.set(cachePayload);
  }

  return { ...vatSession, transactions, warnings };
}

/**
 * Transforms a stored VatSession (or raw Firestore data) into the Mobile API shape.
 * Field names match iOS VatSessionDTO CodingKeys exactly.
 *
 * `transactions` and `warnings` are passed through when available (populated during
 * recalculate and stored in the Firestore cache). They may be null for legacy cached
 * documents that pre-date this feature — iOS handles null gracefully.
 */
export function toMobileVatSession(
  session: Partial<VatSession> & { period: string } & {
    transactions?: MobileVatTransaction[] | null;
    warnings?: MobileVatWarning[] | null;
  },
): MobileVatSession {
  const { start, end } = periodBounds(session.period);
  return {
    period: session.period,
    period_start: start,
    period_end: end,
    income_total_ils: roundMoney(Number(session.totalIncome ?? 0)),
    expense_total_ils: roundMoney(Number(session.totalExpenses ?? 0)),
    output_vat_ils: roundMoney(Number(session.totalOutputVat ?? 0)),
    input_vat_ils: roundMoney(Number(session.totalInputVat ?? 0)),
    net_vat_payable_ils: roundMoney(Number(session.netVatToPay ?? 0)),
    withholding_tax_ils: roundMoney(Number(session.totalWithholdingTax ?? 0)),
    transaction_count: (Number(session.incomeCount ?? 0)) + (Number(session.expenseCount ?? 0)),
    review_count: Number(session.reviewCount ?? 0),
    last_calculated_at: session.updatedAt ?? new Date().toISOString(),
    transactions: session.transactions ?? null,
    warnings: session.warnings ?? null,
  };
}
