/**
 * Shared helpers for the Firestore data layer.
 *
 * All repository modules import from here instead of duplicating
 * db(), users(), toDate(), normalizers, etc.
 */

import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import { getBimonthlyPeriod } from '@/lib/vat/calculator';
import { getAppDataSource } from '@/lib/env/server-app-hosting-env';

export type AnyData = Record<string, any>;

export function db() {
  return getFirebaseAdminFirestore();
}

export function isDataConnect() {
  return getAppDataSource() === 'dataconnect';
}

export function users(userId: string) {
  const firestore = db();
  if (!firestore) {
    return null;
  }
  return firestore.collection('users').doc(userId);
}

/**
 * Round a currency value to 2 decimal places (agora precision).
 * Firestore stores numbers as IEEE 754 doubles; rounding at write time
 * prevents accumulated floating-point drift in financial totals.
 */
export function roundCurrency(value: number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Math.round(Number(value) * 100) / 100;
}

export function toDate(value: any) {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  if (typeof value?.toDate === 'function') return value.toDate();
  return new Date(value);
}

export function computeNeedsReview(data: AnyData): boolean {
  if (data.aiStatus === 'REJECTED') return false;
  if (data.aiStatus === 'FLAGGED' || data.aiStatus === 'MANUAL_REVIEW') return true;
  if (!data.invoiceNumber || String(data.invoiceNumber).trim() === '') return true;
  if (Number(data.totalAmount || 0) <= 0) return true;
  return false;
}

export function normalizeInvoiceRecord(invoice: AnyData): AnyData {
  const amount = Number(invoice.amount || 0);
  const vat = Number(invoice.vat ?? invoice.vatAmount ?? 0);
  const totalAmount = Number(invoice.totalAmount ?? amount + vat);
  const rawDate = invoice.date ?? invoice.invoiceDate ?? new Date().toISOString();
  const createdAt = invoice.createdAt ? toDate(invoice.createdAt).toISOString() : new Date().toISOString();

  return {
    ...invoice,
    senderName: invoice.senderName ?? invoice.vendorName ?? 'Unknown',
    senderEmail: invoice.senderEmail ?? null,
    vat,
    totalAmount,
    date: toDate(rawDate).toISOString(),
    createdAt,
    updatedAt: invoice.updatedAt ? toDate(invoice.updatedAt).toISOString() : createdAt,
    deletedAt: invoice.deletedAt ? toDate(invoice.deletedAt).toISOString() : null,
    isDeleted: Boolean(invoice.isDeleted),
    driveFileId: invoice.driveFileId ?? invoice.googleDriveFileId ?? null,
    driveFileUrl: invoice.driveFileUrl ?? null,
    period: invoice.period ?? String(rawDate).slice(0, 7),
    vatPeriod: invoice.vatPeriod ?? getBimonthlyPeriod(toDate(rawDate)),
    reportingPeriod: invoice.reportingPeriod ?? 'bimonthly',
    withholdingTax:
      invoice.withholdingTax === null || invoice.withholdingTax === undefined
        ? null
        : Number(invoice.withholdingTax),
    senderTaxId: invoice.senderTaxId ?? null,
    category: invoice.category ?? null,
    paymentStatus: invoice.paymentStatus ?? 'pending',
    dueDate: invoice.dueDate ? toDate(invoice.dueDate).toISOString() : null,
    paidAmount: Number(invoice.paidAmount ?? 0),
    allocationNumber: invoice.allocationNumber ?? null,
    taxSessionId: invoice.taxSessionId ?? null,
  };
}

export function normalizeExpenseRecord(expense: AnyData): AnyData {
  const amount = Number(expense.amount || 0);
  const vat = Number(expense.vat ?? expense.vatAmount ?? 0);
  const totalAmount = Number(expense.totalAmount ?? amount + vat);
  const rawDate = expense.date ?? new Date().toISOString();
  const createdAt = expense.createdAt ? toDate(expense.createdAt).toISOString() : new Date().toISOString();

  return {
    ...expense,
    description: expense.description ?? expense.vendorName ?? 'Expense',
    senderEmail: expense.senderEmail ?? null,
    vat,
    totalAmount,
    date: toDate(rawDate).toISOString(),
    createdAt,
    updatedAt: expense.updatedAt ? toDate(expense.updatedAt).toISOString() : createdAt,
    deletedAt: expense.deletedAt ? toDate(expense.deletedAt).toISOString() : null,
    isDeleted: Boolean(expense.isDeleted),
    supplierTaxId: expense.supplierTaxId ?? null,
    category: expense.category ?? null,
    driveFileId: expense.driveFileId ?? null,
    imageUrl: expense.imageUrl ?? null,
    withholdingTax:
      expense.withholdingTax === null || expense.withholdingTax === undefined
        ? null
        : Number(expense.withholdingTax),
    taxSessionId: expense.taxSessionId ?? null,
    vatPeriod: expense.vatPeriod ?? getBimonthlyPeriod(toDate(rawDate)),
    reportingPeriod: expense.reportingPeriod ?? 'bimonthly',
  };
}
