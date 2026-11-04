/**
 * Invoice CRUD operations for Firestore.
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
  normalizeInvoiceRecord,
} from './shared';

function invoiceDoc(userId: string, id: string) {
  const u = users(userId);
  return u?.collection('invoices').doc(id) || null;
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

export async function listInvoicesFirebase(
  userId: string,
  params: { period?: string | null; page: number; limit: number; taxSessionId?: string | null },
): Promise<{ invoices: AnyData[]; total: number }> {
  if (isDataConnect()) {
    const range = params.period ? getDateRangeForReportingWindow(params.period) : null;
    return dc.listInvoices(userId, range?.start, range?.endExclusive).then((invoices) => ({
      invoices: invoices
        .map((invoice) => normalizeInvoiceRecord(invoice as AnyData))
        .filter((invoice) => !params.taxSessionId || invoice.taxSessionId === params.taxSessionId),
      total: invoices.length,
    }));
  }

  const u = users(userId);
  if (!u) return { invoices: [], total: 0 };

  const periodRange = params.period ? getDateRangeForReportingWindow(params.period) : null;

  let baseQuery = u.collection('invoices').where('isDeleted', '==', false);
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

  const invoices = pageSnap.docs.map((doc): AnyData => {
    const data = doc.data();
    return {
      id: doc.id,
      ...data,
      date: toDate(data.date).toISOString(),
      createdAt: toDate(data.createdAt).toISOString(),
    };
  });
  const total = countSnap.data().count;

  return { invoices: invoices.map((invoice) => normalizeInvoiceRecord(invoice)), total };
}

export async function getInvoiceFirebase(userId: string, id: string) {
  if (isDataConnect()) {
    return dc
      .listInvoices(userId)
      .then((list) => list.find((invoice) => invoice.id === id) || null)
      .then((invoice) => (invoice ? normalizeInvoiceRecord(invoice as AnyData) : null));
  }

  const ref = invoiceDoc(userId, id);
  if (!ref) return null;
  const snap = await ref.get();
  if (!snap.exists) return null;
  const data = { id: snap.id, ...snap.data() } as AnyData;
  return normalizeInvoiceRecord(data);
}

export async function createInvoiceFirebase(userId: string, data: AnyData) {
  if (isDataConnect()) {
    return dc.createInvoice({
      uid: userId,
      senderName: data.vendorName || data.senderName || 'Unknown',
      amount: Number(data.amount || 0),
      vat: Number(data.vatAmount || data.vat || 0),
      totalAmount: Number(data.totalAmount || 0),
      date: (data.date ? new Date(data.date) : new Date()).toISOString(),
      senderEmail: data.senderEmail || null,
      taxId: data.senderTaxId || data.supplierTaxId || null,
      category: data.category || null,
      paymentStatus: data.paymentStatus || 'pending',
    });
  }

  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');
  const ref = u.collection('invoices').doc();
  const now = new Date();
  const invoice = {
    id: ref.id,
    userId,
    senderName: data.senderName,
    senderEmail: data.senderEmail || '',
    amount: roundCurrency(data.amount),
    vat: roundCurrency(data.vat),
    totalAmount: roundCurrency(data.totalAmount),
    withholdingTax: data.withholdingTax === null || data.withholdingTax === undefined ? null : roundCurrency(data.withholdingTax),
    date: toDate(data.date),
    period: data.period,
    category: data.category || null,
    aiStatus: data.aiStatus || 'MANUAL_REVIEW',
    driveFileUrl: data.driveFileUrl || null,
    driveFileId: data.driveFileId || null,
    contentRaw: data.contentRaw || null,
    summary: data.summary || null,
    gmailMessageId: data.gmailMessageId || null,
    gmailThreadId: data.gmailThreadId || null,
    gmailAttachmentId: data.gmailAttachmentId || null,
    emailSubject: data.emailSubject || null,
    isRegularSender: Boolean(data.isRegularSender),
    invoiceNumber: data.invoiceNumber || null,
    senderTaxId: data.senderTaxId || null,
    branch: data.branch || null,
    address: data.address || null,
    documentType: data.documentType || null,
    currency: data.currency || 'ILS',
    paymentStatus: data.paymentStatus || 'pending',
    dueDate: data.dueDate ? toDate(data.dueDate) : null,
    paidAmount: roundCurrency(data.paidAmount ?? 0),
    allocationNumber: data.allocationNumber || null,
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
    validationNotes: data.validationNotes || null,
    reviewReasons: mergedReviewReasons(data.reviewReasons) || [],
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
  (invoice as AnyData).needsReview = finalNeedsReview(data, computeNeedsReview(invoice));
  await ref.set(invoice);
  return {
    ...invoice,
    date: invoice.date.toISOString(),
    createdAt: invoice.createdAt.toISOString(),
    updatedAt: invoice.updatedAt.toISOString(),
  };
}

export async function updateInvoiceFirebase(userId: string, id: string, data: AnyData) {
  if (isDataConnect()) {
    const updateData: any = { id };
    if (data.amount !== undefined) updateData.amount = Number(data.amount);
    if (data.vat !== undefined) updateData.vat = Number(data.vat);
    if (data.totalAmount !== undefined) updateData.totalAmount = Number(data.totalAmount);
    if (data.date !== undefined) updateData.date = (data.date ? new Date(data.date) : new Date()).toISOString();
    if (data.senderName !== undefined || data.vendorName !== undefined) updateData.senderName = data.senderName || data.vendorName;
    if (data.senderEmail !== undefined) updateData.senderEmail = data.senderEmail;
    if (data.senderTaxId !== undefined) updateData.taxId = data.senderTaxId;
    if (data.category !== undefined) updateData.category = data.category;
    if (data.paymentStatus !== undefined) updateData.paymentStatus = data.paymentStatus;
    
    await dc.updateInvoice(updateData);
    return getInvoiceFirebase(userId, id);
  }

  const ref = invoiceDoc(userId, id);
  if (!ref) throw new Error('Firebase Firestore is not configured');
  const existing = await ref.get();
  if (!existing.exists) return null;
  const patch: AnyData = {};
  for (const key of ['senderName', 'senderEmail', 'category', 'aiStatus', 'invoiceNumber', 'senderTaxId', 'currency', 'branch', 'address', 'documentType', 'summary', 'contentRaw', 'paymentStatus', 'allocationNumber', 'validationNotes', 'businessRelevance', 'taxSessionId', 'mobileExternalId', 'sourceExternalId', 'fileChecksum', 'vatPeriod', 'reportingPeriod', 'gmailMessageId', 'gmailThreadId', 'gmailAttachmentId', 'emailSubject', 'status', 'notTaxRelevant', 'customerName', 'customerTaxId', 'transactionType', 'originalAmount', 'exchangeRate', 'amountIls', 'storageUrl', 'storagePath', 'originalFileName', 'mimeType', 'relatedFiles', 'fieldEvidence', 'evidenceConflictResolvedAt', 'exclusionReason', 'exclusionNote', 'excludedAt', 'driveFolderId', 'driveFileId', 'driveFileUrl']) {
    if (data[key] !== undefined) patch[key] = data[key];
  }
  if (data.reviewReasons !== undefined) {
    patch.reviewReasons = mergedReviewReasons((existing.data() as AnyData).reviewReasons, data.reviewReasons) || [];
  }
  for (const key of ['corrections', 'auditEvents']) {
    if (data[key] !== undefined) patch[key] = data[key];
  }
  for (const key of ['amount', 'vat', 'totalAmount', 'withholdingTax', 'paidAmount']) {
    if (data[key] !== undefined) patch[key] = data[key] === null ? null : Number(data[key]);
  }
  if (data.dueDate !== undefined) {
    patch.dueDate = data.dueDate ? toDate(data.dueDate) : null;
  }
  if (data.date !== undefined) {
    const date = toDate(data.date);
    patch.date = date;
    patch.period = date.toISOString().slice(0, 7);
  }
  const merged = { ...existing.data(), ...patch };
  patch.needsReview = finalNeedsReview(data, computeNeedsReview(merged));
  patch.updatedAt = data.updatedAt ? toDate(data.updatedAt) : new Date();

  await ref.set(patch, { merge: true });
  return getInvoiceFirebase(userId, id);
}

/**
 * Updates the VAT category with an audit-trail entry appended to
 * `category_history` (arrayUnion). Returns the updated record or null when
 * the invoice does not exist.
 */
export async function updateInvoiceCategoryFirebase(
  userId: string,
  id: string,
  toCategory: string,
  entry: import('@/lib/vat/category-types').CategoryHistoryEntry,
) {
  const ref = invoiceDoc(userId, id);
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
  return getInvoiceFirebase(userId, id);
}

export async function softDeleteInvoiceFirebase(userId: string, id: string, updatedAt: Date = new Date()) {
  const ref = invoiceDoc(userId, id);
  if (!ref) return false;
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.set({ deletedAt: updatedAt, isDeleted: true, needsReview: false, updatedAt }, { merge: true });
  return true;
}

export async function restoreInvoiceFirebase(userId: string, id: string) {
  const ref = invoiceDoc(userId, id);
  if (!ref) return false;
  const snap = await ref.get();
  if (!snap.exists) return false;
  const data = snap.data() as AnyData;
  await ref.set({ deletedAt: null, isDeleted: false, updatedAt: new Date() }, { merge: true });
  const merged = { ...data, deletedAt: null, isDeleted: false };
  await ref.set({ needsReview: computeNeedsReview(merged) }, { merge: true });
  return getInvoiceFirebase(userId, id);
}

export async function deleteInvoiceFirebase(userId: string, id: string) {
  const ref = invoiceDoc(userId, id);
  if (!ref) return false;
  await ref.delete();
  return true;
}

export async function hasInvoiceByGmailMessageIdFirebase(userId: string, gmailMessageId: string): Promise<boolean> {
  const messageId = gmailMessageId.trim();
  if (!messageId) return false;

  if (isDataConnect()) {
    const invoices = await dc.listInvoices(userId);
    return invoices.some((invoice) => {
      const normalized = normalizeInvoiceRecord(invoice as AnyData);
      return !normalized.deletedAt && normalized.gmailMessageId === messageId;
    });
  }

  const u = users(userId);
  if (!u) return false;
  const snap = await u
    .collection('invoices')
    .where('gmailMessageId', '==', messageId)
    .where('isDeleted', '==', false)
    .limit(1)
    .get();
  return !snap.empty;
}

/** Convenience: load all invoices for a period (uses list with high limit). */
export async function getInvoicesFromFirebase(userId: string, period: string) {
  const { invoices } = await listInvoicesFirebase(userId, { period, page: 1, limit: 10000 });
  return invoices;
}
