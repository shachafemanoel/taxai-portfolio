/**
 * @module app-data
 *
 * Barrel re-export for the Firestore data layer.
 *
 * All concrete implementations live in focused domain modules:
 *   - shared.ts                      — helpers (db, users, toDate, normalizers)
 *   - invoice-repository.ts          — Invoice CRUD
 *   - expense-repository.ts          — Expense CRUD
 *   - settings-repository.ts         — User settings
 *   - bank-transaction-repository.ts — Bank transactions
 *   - record-finder.ts               — Dedup / identity lookups
 *   - reporting-repository.ts        — Review queue, deleted records, reports
 *   - document-link-repository.ts    — DocumentLink CRUD
 *   - automation-log-repository.ts   — Job logs & notifications
 *   - batch-utils.ts                 — Firestore batch helpers
 *
 * This file exists solely for backward compatibility — all existing imports of
 * the form `import { x } from '@/lib/firebase/app-data'` continue to work.
 */

// ── Shared helpers & types ────────────────────────────────────────────────────
export type { AnyData } from './shared';
export { db, isDataConnect, users, toDate, computeNeedsReview, normalizeInvoiceRecord, normalizeExpenseRecord } from './shared';

// ── Invoice ───────────────────────────────────────────────────────────────────
export {
  listInvoicesFirebase,
  getInvoiceFirebase,
  createInvoiceFirebase,
  updateInvoiceFirebase,
  softDeleteInvoiceFirebase,
  restoreInvoiceFirebase,
  deleteInvoiceFirebase,
  hasInvoiceByGmailMessageIdFirebase,
  getInvoicesFromFirebase,
} from './invoice-repository';

// ── Expense ───────────────────────────────────────────────────────────────────
export {
  listExpensesFirebase,
  getExpenseFirebase,
  createExpenseFirebase,
  updateExpenseFirebase,
  softDeleteExpenseFirebase,
  restoreExpenseFirebase,
  deleteExpenseFirebase,
  hasExpenseByGmailMessageIdFirebase,
  getExpensesFromFirebase,
} from './expense-repository';

// ── Settings ──────────────────────────────────────────────────────────────────
export { getSettingsFirebase, upsertSettingsFirebase } from './settings-repository';

// ── Bank transactions ─────────────────────────────────────────────────────────
export {
  listBankTransactionsFirebase,
  createBankTransactionFirebase,
  updateBankTransactionFirebase,
  deleteBankTransactionFirebase,
  countUnmatchedBankTransactionsFirebase,
} from './bank-transaction-repository';

// ── Record finders / deduplication ────────────────────────────────────────────
export type { DuplicateDocumentCandidate } from './record-finder';
export {
  findDuplicateDocumentFirebase,
  findRecordByDriveFileIdFirebase,
  findRecordByGmailIdFirebase,
  findRecordByChecksumFirebase,
  findRecordByMobileExternalIdFirebase,
} from './record-finder';

// ── Reporting, review queue, deleted records ──────────────────────────────────
export type { DeletedTombstoneRecord } from './reporting-repository';
export {
  listNeedsReviewFirebase,
  countNeedsReviewFirebase,
  listDeletedFirebase,
  listDeletedRecordsSince,
  listDeletedIdsSince,
  getMonthlyReportFromFirebase,
  getAnnualTurnoverFirebase,
  getInvoiceAgingFirebase,
} from './reporting-repository';

// ── Document links ────────────────────────────────────────────────────────────
export {
  createDocumentLinkFirebase,
  listDocumentLinksFirebase,
  deleteDocumentLinkFirebase,
} from './document-link-repository';

// ── Automation logs & notifications ───────────────────────────────────────────
export type { AutomationJobLogRecord, AutomationNotificationRecord } from './automation-log-repository';
export {
  appendAutomationJobLogFirebase,
  listAutomationJobLogsFirebase,
  appendAutomationNotificationFirebase,
  listAutomationNotificationsFirebase,
} from './automation-log-repository';

// ── clearAllInvoicesAndExpenses ───────────────────────────────────────────────
// Kept in the barrel because it orchestrates across multiple collections.
import { users } from './shared';
import { batchDeleteCollection } from './batch-utils';

export async function clearAllInvoicesAndExpenses(userId: string) {
  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');

  const collectionsToClear = ['invoices', 'expenses', 'scanJobs', 'bankTransactions'] as const;
  const results: Record<string, number> = {};

  for (const colName of collectionsToClear) {
    results[colName] = await batchDeleteCollection(u.collection(colName));
  }

  console.log(`[cleanup] Cleared data for user ${userId}:`, results);

  return {
    success: true,
    deletedInvoices: results.invoices,
    deletedExpenses: results.expenses,
    deletedScanJobs: results.scanJobs,
    deletedBankTransactions: results.bankTransactions,
  };
}

