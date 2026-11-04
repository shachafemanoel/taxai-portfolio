/**
 * Expense CRUD operations for Firestore.
 */

import { getDateRangeForReportingWindow } from '@/lib/reporting/windows';
import * as dc from './dataconnect-data';
import {
  type AnyData,
  isDataConnect,
  users,
  toDate,
  roundCurrency,
  computeNeedsReview,
  normalizeExpenseRecord,
} from './shared';

function expenseDoc(userId: string, id: string) {
  const u = users(userId);
  return u?.collection('expenses').doc(id) || null;
}

function mergedReviewReasons(...sources: unknown[]): string[] | undefined {
  const reasons = new Set<string>();
  for (const source of sources) {
    if (!Array.isArray(source)) continue;
    for (const reason of source) {
      const text = String(reason || '').trim();
      if (text) reasons.add(text);
    }
  }
  return reasons.size > 0 ? Array.from(reasons) : undefined;
}

function finalNeedsReview(input: AnyData, computed: boolean): boolean {
  return input.needsReview === true || computed;
}

export async function listExpensesFirebase(
  userId: string,
  params: { period?: string | null; page: number; limit: number; taxSessionId?: string | null },
): Promise<{ expenses: AnyData[]; total: number }> {
  if (isDataConnect()) {
    const range = params.period ? getDateRangeForReportingWindow(params.period) : null;
    return dc.listExpenses(userId, range?.start, range?.endExclusive).then((expenses) => ({
      expenses: expenses
        .map((expense) => normalizeExpenseRecord(expense as AnyData))
        .filter((expense) => !params.taxSessionId || expense.taxSessionId === params.taxSessionId),
      total: expenses.length,
    }));
  }

  const u = users(userId);
  if (!u) return { expenses: [], total: 0 };

  const periodRange = params.period ? getDateRangeForReportingWindow(params.period) : null;

  let baseQuery = u.collection('expenses').where('isDeleted', '==', false);
  if (params.taxSessionId) {
    // Composite index: [isDeleted ASC, taxSessionId ASC, date DESC]
    baseQuery = baseQuery.where('taxSessionId', '==', params.taxSessionId);
  }
  if (periodRange) {
    baseQuery = baseQuery
      .where('date', '>=', periodRange.start)
      .where('date', '<', periodRange.endExclusive);
  }
  const orderedQuery = baseQuery.orderBy('date', 'desc');

  const [countSnap, pageSnap] = await Promise.all([
    orderedQuery.count().get(),
    orderedQuery.offset((params.page - 1) * params.limit).limit(params.limit).get(),
  ]);

  const expenses = pageSnap.docs.map((doc): AnyData => {
    const data = doc.data();
    return {
      id: doc.id,
      ...data,
      date: toDate(data.date).toISOString(),
      createdAt: toDate(data.createdAt).toISOString(),
    };
  });
  const total = countSnap.data().count;

  return { expenses: expenses.map((expense) => normalizeExpenseRecord(expense)), total };
}

export async function getExpenseFirebase(userId: string, id: string) {
  if (isDataConnect()) {
    return dc
      .listExpenses(userId)
      .then((list) => list.find((expense) => expense.id === id) || null)
      .then((expense) => (expense ? normalizeExpenseRecord(expense as AnyData) : null));
  }

  const ref = expenseDoc(userId, id);
  if (!ref) return null;
  const snap = await ref.get();
  if (!snap.exists) return null;
  const data = { id: snap.id, ...snap.data() } as AnyData;
  return normalizeExpenseRecord(data);
}

export async function createExpenseFirebase(userId: string, data: AnyData) {
  if (isDataConnect()) {
    return dc.createExpense({
      uid: userId,
      description: data.description || data.vendorName || 'Expense',
      amount: Number(data.amount || 0),
      vat: Number(data.vatAmount || data.vat || 0),
      totalAmount: Number(data.totalAmount || 0),
      date: (data.date ? new Date(data.date) : new Date()).toISOString(),
      category: data.category || null,
      supplierTaxId: data.supplierTaxId || null,
    });
  }

  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');
  const ref = u.collection('expenses').doc();
  const now = new Date();
  const expense = {
    id: ref.id,
    userId,
    description: data.description,
    senderEmail: data.senderEmail != null && String(data.senderEmail).trim() ? String(data.senderEmail).trim() : null,
    amount: roundCurrency(data.amount),
    vat: roundCurrency(data.vat),
    totalAmount: roundCurrency(data.totalAmount),
    date: toDate(data.date),
    period: toDate(data.date).toISOString().slice(0, 7),
    category: data.category || null,
    aiStatus: data.aiStatus || 'MANUAL_REVIEW',
    imageUrl: data.imageUrl || null,
    driveFileId: data.driveFileId || null,
    contentRaw: data.contentRaw || null,
    summary: data.summary || null,
    extractionMeta: data.extractionMeta || null,
    vatMeta: data.vatMeta || null,
    reviewMeta: data.reviewMeta || null,
    validationNotes: data.validationNotes || null,
    reviewReasons: mergedReviewReasons(data.reviewReasons) || [],
    gmailMessageId: data.gmailMessageId || null,
    gmailThreadId: data.gmailThreadId || null,
    gmailAttachmentId: data.gmailAttachmentId || null,
    emailSubject: data.emailSubject || null,
    invoiceNumber: data.invoiceNumber || null,
    supplierTaxId: data.supplierTaxId || null,
    branch: data.branch || null,
    address: data.address || null,
    documentType: data.documentType || null,
    paymentMethod: data.paymentMethod || null,
    cardLastFour: data.cardLastFour || null,
    installments: data.installments != null ? Number(data.installments) : null,
    withholdingTax:
      data.withholdingTax === null || data.withholdingTax === undefined
        ? null
        : roundCurrency(data.withholdingTax),
    currency: data.currency || 'ILS',
    storageUrl: data.storageUrl || null,
    storagePath: data.storagePath || null,
    originalFileName: data.originalFileName || null,
    mimeType: data.mimeType || null,
    relatedFiles: Array.isArray(data.relatedFiles) ? data.relatedFiles : [],
    fieldEvidence: Array.isArray(data.fieldEvidence) ? data.fieldEvidence : [],
    notTaxRelevant: data.notTaxRelevant === true,
    exclusionReason: data.exclusionReason || null,
    exclusionNote: data.exclusionNote || null,
    excludedAt: data.excludedAt ? toDate(data.excludedAt) : null,
    driveFolderId: data.driveFolderId || null,
    businessRelevance: data.businessRelevance || null,
    taxSessionId: data.taxSessionId || null,
    mobileExternalId: data.mobileExternalId || null,
    sourceExternalId: data.sourceExternalId || null,
    fileChecksum: data.fileChecksum || null,
    vatPeriod: data.vatPeriod || null,
    reportingPeriod: data.reportingPeriod || null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    isDeleted: false,
  };
  (expense as AnyData).needsReview = finalNeedsReview(data, computeNeedsReview(expense));
  await ref.set(expense);
  return {
    ...expense,
    date: expense.date.toISOString(),
    createdAt: expense.createdAt.toISOString(),
    updatedAt: expense.updatedAt.toISOString(),
  };
}

export async function updateExpenseFirebase(userId: string, id: string, data: AnyData) {
  if (isDataConnect()) {
    const updateData: any = { id };
    if (data.amount !== undefined) updateData.amount = Number(data.amount);
    if (data.vat !== undefined) updateData.vat = Number(data.vat);
    if (data.totalAmount !== undefined) updateData.totalAmount = Number(data.totalAmount);
    if (data.date !== undefined) updateData.date = (data.date ? new Date(data.date) : new Date()).toISOString();
    if (data.description !== undefined || data.vendorName !== undefined) updateData.description = data.description || data.vendorName;
    if (data.supplierTaxId !== undefined) updateData.supplierTaxId = data.supplierTaxId;
    if (data.category !== undefined) updateData.category = data.category;
    
    await dc.updateExpense(updateData);
    return getExpenseFirebase(userId, id);
  }

  const ref = expenseDoc(userId, id);
  if (!ref) throw new Error('Firebase Firestore is not configured');
  const existing = await ref.get();
  if (!existing.exists) return null;
  const patch: AnyData = {};
  for (const key of ['description', 'senderEmail', 'category', 'invoiceNumber', 'supplierTaxId', 'aiStatus', 'currency', 'branch', 'address', 'documentType', 'paymentMethod', 'cardLastFour', 'installments', 'summary', 'contentRaw', 'validationNotes', 'businessRelevance', 'taxSessionId', 'mobileExternalId', 'sourceExternalId', 'fileChecksum', 'vatPeriod', 'reportingPeriod', 'gmailMessageId', 'gmailThreadId', 'gmailAttachmentId', 'emailSubject', 'status', 'notTaxRelevant', 'customerName', 'customerTaxId', 'transactionType', 'originalAmount', 'exchangeRate', 'amountIls', 'allocationNumber', 'storageUrl', 'storagePath', 'originalFileName', 'mimeType', 'relatedFiles', 'fieldEvidence', 'evidenceConflictResolvedAt', 'exclusionReason', 'exclusionNote', 'excludedAt', 'driveFolderId', 'driveFileId', 'driveFileUrl']) {
    if (data[key] !== undefined) patch[key] = data[key];
  }
  if (data.reviewReasons !== undefined) {
    patch.reviewReasons = mergedReviewReasons((existing.data() as AnyData).reviewReasons, data.reviewReasons) || [];
  }
  for (const key of ['corrections', 'auditEvents']) {
    if (data[key] !== undefined) patch[key] = data[key];
  }
  for (const key of ['extractionMeta', 'vatMeta', 'reviewMeta']) {
    if (data[key] !== undefined) patch[key] = data[key];
  }
  for (const key of ['amount', 'vat', 'totalAmount']) {
    if (data[key] !== undefined) patch[key] = Number(data[key]);
  }
  if (data.withholdingTax !== undefined) {
    patch.withholdingTax =
      data.withholdingTax === null || data.withholdingTax === '' ? null : Number(data.withholdingTax);
  }
  if (data.date !== undefined) patch.date = toDate(data.date);

  const merged = { ...existing.data(), ...patch };
  patch.needsReview = finalNeedsReview(data, computeNeedsReview(merged));
  patch.updatedAt = data.updatedAt ? toDate(data.updatedAt) : new Date();

  await ref.set(patch, { merge: true });
  return getExpenseFirebase(userId, id);
}

/**
 * Updates the VAT category with an audit-trail entry appended to
 * `category_history` (arrayUnion). Returns the updated record or null when
 * the expense does not exist.
 */
export async function updateExpenseCategoryFirebase(
  userId: string,
  id: string,
  toCategory: string,
  entry: import('@/lib/vat/category-types').CategoryHistoryEntry,
) {
  const ref = expenseDoc(userId, id);
  if (!ref) throw new Error('Firebase Firestore is not configured');
  const existing = await ref.get();
  if (!existing.exists) return null;

  const { FieldValue } = await import('firebase-admin/firestore');
  await ref.set(
    {
      category: toCategory,
      category_history: FieldValue.arrayUnion(entry),
      updatedAt: new Date(),
    },
    { merge: true },
  );
  return getExpenseFirebase(userId, id);
}

export async function softDeleteExpenseFirebase(userId: string, id: string, updatedAt: Date = new Date()) {
  const ref = expenseDoc(userId, id);
  if (!ref) return false;
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.set({
    deletedAt: updatedAt,
    isDeleted: true,
    updatedAt,
  }, { merge: true });
  return true;
}

export async function restoreExpenseFirebase(userId: string, id: string) {
  const ref = expenseDoc(userId, id);
  if (!ref) return false;
  const snap = await ref.get();
  if (!snap.exists) return false;
  const data = snap.data() as AnyData;
  await ref.set({ deletedAt: null, isDeleted: false, updatedAt: new Date() }, { merge: true });
  const merged = { ...data, deletedAt: null, isDeleted: false };
  await ref.set({ needsReview: computeNeedsReview(merged) }, { merge: true });
  return getExpenseFirebase(userId, id);
}

export async function deleteExpenseFirebase(userId: string, id: string) {
  const ref = expenseDoc(userId, id);
  if (!ref) return false;
  await ref.delete();
  return true;
}

export async function hasExpenseByGmailMessageIdFirebase(userId: string, gmailMessageId: string): Promise<boolean> {
  const messageId = gmailMessageId.trim();
  if (!messageId) return false;

  if (isDataConnect()) {
    const expenses = await dc.listExpenses(userId);
    return expenses.some((expense) => {
      const normalized = normalizeExpenseRecord(expense as AnyData);
      return !normalized.deletedAt && normalized.gmailMessageId === messageId;
    });
  }

  const u = users(userId);
  if (!u) return false;
  const snap = await u
    .collection('expenses')
    .where('gmailMessageId', '==', messageId)
    .where('isDeleted', '==', false)
    .limit(1)
    .get();
  return !snap.empty;
}

/** Convenience: load all expenses for a period (uses list with high limit). */
export async function getExpensesFromFirebase(userId: string, period: string) {
  const { expenses } = await listExpensesFirebase(userId, { period, page: 1, limit: 10000 });
  return expenses;
}
