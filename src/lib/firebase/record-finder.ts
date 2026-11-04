/**
 * Record lookup / deduplication queries for Firestore.
 */

import * as dc from './dataconnect-data';
import {
  type AnyData,
  isDataConnect,
  users,
  toDate,
  normalizeInvoiceRecord,
  normalizeExpenseRecord,
} from './shared';

// ── Types ───────────────────────────────────────────────────────────────────

export type DuplicateDocumentCandidate = {
  kind: 'invoice' | 'expense';
  id?: string;
  date: string;
  name: string;
  totalAmount: number;
};

// ── Helpers ─────────────────────────────────────────────────────────────────

function duplicateCandidateFromDoc(
  kind: DuplicateDocumentCandidate['kind'],
  doc: FirebaseFirestore.QueryDocumentSnapshot,
): DuplicateDocumentCandidate | null {
  const data = doc.data();
  if (data.isDeleted) return null;

  return {
    kind,
    id: doc.id,
    date: toDate(data.date).toISOString(),
    name: String(kind === 'invoice' ? data.senderName || '' : data.description || ''),
    totalAmount: Number(data.totalAmount || 0),
  };
}

function duplicateCandidateFromRecord(
  kind: DuplicateDocumentCandidate['kind'],
  record: AnyData,
): DuplicateDocumentCandidate | null {
  if (record.isDeleted) return null;

  return {
    kind,
    id: record.id ? String(record.id) : undefined,
    date: toDate(record.date).toISOString(),
    name: String(kind === 'invoice' ? record.senderName || '' : record.description || ''),
    totalAmount: Number(record.totalAmount || 0),
  };
}

// ── Duplicate finder ────────────────────────────────────────────────────────

export async function findDuplicateDocumentFirebase(
  userId: string,
  params: {
    invoiceNumber?: string | null;
    supplierName?: string | null;
    supplierTaxId?: string | null;
    totalAmount?: number | null;
  },
): Promise<{ exact: DuplicateDocumentCandidate | null; near: DuplicateDocumentCandidate | null }> {
  const invoiceNumber = params.invoiceNumber?.trim();
  const supplierName = params.supplierName?.trim();
  const supplierTaxId = params.supplierTaxId?.trim();
  const totalAmount = Number(params.totalAmount || 0);

  if (!supplierName || (!invoiceNumber && totalAmount <= 0)) {
    return { exact: null, near: null };
  }

  if (isDataConnect()) {
    const [invoices, expenses] = await Promise.all([dc.listInvoices(userId), dc.listExpenses(userId)]);
    const invoiceRecords = invoices.map((invoice) => normalizeInvoiceRecord(invoice as AnyData));
    const expenseRecords = expenses.map((expense) => normalizeExpenseRecord(expense as AnyData));

    const exactInvoice = invoiceNumber
      ? invoiceRecords.find((row) =>
          row.invoiceNumber === invoiceNumber &&
          (supplierTaxId ? row.senderTaxId === supplierTaxId : row.senderName === supplierName),
        )
      : null;
    const exactExpense = invoiceNumber
      ? expenseRecords.find((row) =>
          row.invoiceNumber === invoiceNumber &&
          (supplierTaxId ? row.supplierTaxId === supplierTaxId : row.description === supplierName),
        )
      : null;
    const exact = exactInvoice
      ? duplicateCandidateFromRecord('invoice', exactInvoice)
      : exactExpense
        ? duplicateCandidateFromRecord('expense', exactExpense)
        : null;

    const lowerSupplier = supplierName.toLowerCase();
    const nearRows = totalAmount > 0
      ? [
          ...invoiceRecords.map((row) => ({ kind: 'invoice' as const, row })),
          ...expenseRecords.map((row) => ({ kind: 'expense' as const, row })),
        ]
      : [];
    const nearMatch = nearRows.find(({ row }) => {
      const candidateName = String(row.senderName || row.description || '').toLowerCase();
      const candidateTotal = Number(row.totalAmount || 0);
      return candidateName === lowerSupplier && Math.abs(candidateTotal - totalAmount) <= totalAmount * 0.02 + 1;
    });

    return {
      exact,
      near: nearMatch ? duplicateCandidateFromRecord(nearMatch.kind, nearMatch.row) : null,
    };
  }

  const u = users(userId);
  if (!u) return { exact: null, near: null };

  const exactQueries: Array<Promise<FirebaseFirestore.QuerySnapshot>> = [];
  if (invoiceNumber) {
    exactQueries.push(
      u.collection('invoices').where('invoiceNumber', '==', invoiceNumber).limit(20).get(),
      u.collection('expenses').where('invoiceNumber', '==', invoiceNumber).limit(20).get(),
    );
  }

  const nearQueries: Array<Promise<FirebaseFirestore.QuerySnapshot>> = [];
  if (totalAmount > 0) {
    nearQueries.push(
      u.collection('invoices').where('senderName', '==', supplierName).limit(50).get(),
      u.collection('expenses').where('description', '==', supplierName).limit(50).get(),
    );
  }

  const [exactSnaps, nearSnaps] = await Promise.all([
    Promise.all(exactQueries),
    Promise.all(nearQueries),
  ]);

  let exact: DuplicateDocumentCandidate | null = null;
  if (exactSnaps.length === 2) {
    const [invoiceSnap, expenseSnap] = exactSnaps;
    const invoiceMatch = invoiceSnap.docs.find((doc) => {
      const data = doc.data();
      return !data.isDeleted && (supplierTaxId ? data.senderTaxId === supplierTaxId : data.senderName === supplierName);
    });
    const expenseMatch = expenseSnap.docs.find((doc) => {
      const data = doc.data();
      return !data.isDeleted && (supplierTaxId ? data.supplierTaxId === supplierTaxId : data.description === supplierName);
    });
    exact = invoiceMatch
      ? duplicateCandidateFromDoc('invoice', invoiceMatch)
      : expenseMatch
        ? duplicateCandidateFromDoc('expense', expenseMatch)
        : null;
  }

  let near: DuplicateDocumentCandidate | null = null;
  if (nearSnaps.length === 2) {
    const [invoiceSnap, expenseSnap] = nearSnaps;
    const candidateDocs = [
      ...invoiceSnap.docs.map((doc) => ({ kind: 'invoice' as const, doc })),
      ...expenseSnap.docs.map((doc) => ({ kind: 'expense' as const, doc })),
    ];
    const nearMatch = candidateDocs.find(({ doc }) => {
      const data = doc.data();
      if (data.isDeleted) return false;
      const candidateTotal = Number(data.totalAmount || 0);
      return Math.abs(candidateTotal - totalAmount) <= totalAmount * 0.02 + 1;
    });
    near = nearMatch ? duplicateCandidateFromDoc(nearMatch.kind, nearMatch.doc) : null;
  }

  return { exact, near };
}

// ── Single-field lookups ────────────────────────────────────────────────────

export async function findRecordByDriveFileIdFirebase(
  userId: string,
  driveFileId: string,
): Promise<{ id: string; kind: 'invoice' | 'expense'; isDeleted: boolean } | null> {
  if (!driveFileId) return null;
  const u = users(userId);
  if (!u) return null;
  const [invSnap, expSnap] = await Promise.all([
    u.collection('invoices').where('driveFileId', '==', driveFileId).limit(1).get(),
    u.collection('expenses').where('driveFileId', '==', driveFileId).limit(1).get(),
  ]);
  const doc = !invSnap.empty ? invSnap.docs[0] : !expSnap.empty ? expSnap.docs[0] : null;
  if (!doc) return null;
  const kind: 'invoice' | 'expense' = !invSnap.empty ? 'invoice' : 'expense';
  return { id: doc.id, kind, isDeleted: Boolean(doc.data().isDeleted) };
}

export async function findRecordByGmailIdFirebase(
  userId: string,
  gmailMessageId: string,
  gmailAttachmentId?: string | null,
): Promise<{ id: string; kind: 'invoice' | 'expense'; isDeleted: boolean } | null> {
  if (!gmailMessageId) return null;
  const u = users(userId);
  if (!u) return null;
  const [invSnap, expSnap] = await Promise.all([
    u.collection('invoices').where('gmailMessageId', '==', gmailMessageId).limit(10).get(),
    u.collection('expenses').where('gmailMessageId', '==', gmailMessageId).limit(10).get(),
  ]);
  const filterByAttachment = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
    if (!gmailAttachmentId) return true;
    const data = doc.data();
    return !data.gmailAttachmentId || data.gmailAttachmentId === gmailAttachmentId;
  };
  const invDoc = invSnap.docs.find(filterByAttachment);
  if (invDoc) return { id: invDoc.id, kind: 'invoice', isDeleted: Boolean(invDoc.data().isDeleted) };
  const expDoc = expSnap.docs.find(filterByAttachment);
  if (expDoc) return { id: expDoc.id, kind: 'expense', isDeleted: Boolean(expDoc.data().isDeleted) };
  return null;
}

export async function findRecordByChecksumFirebase(
  userId: string,
  fileChecksum: string,
  options: { includeDeleted?: boolean } = {},
): Promise<{ id: string; kind: 'invoice' | 'expense'; isDeleted: boolean } | null> {
  if (!fileChecksum) return null;

  const u = users(userId);
  if (!u) return null;

  let invoiceQuery: FirebaseFirestore.Query = u.collection('invoices').where('fileChecksum', '==', fileChecksum);
  let expenseQuery: FirebaseFirestore.Query = u.collection('expenses').where('fileChecksum', '==', fileChecksum);
  if (!options.includeDeleted) {
    invoiceQuery = invoiceQuery.where('isDeleted', '==', false);
    expenseQuery = expenseQuery.where('isDeleted', '==', false);
  }

  const [invoiceSnap, expenseSnap] = await Promise.all([
    invoiceQuery.limit(1).get(),
    expenseQuery.limit(1).get(),
  ]);

  if (!invoiceSnap.empty) {
    return { id: invoiceSnap.docs[0].id, kind: 'invoice', isDeleted: Boolean(invoiceSnap.docs[0].data().isDeleted) };
  }
  if (!expenseSnap.empty) {
    return { id: expenseSnap.docs[0].id, kind: 'expense', isDeleted: Boolean(expenseSnap.docs[0].data().isDeleted) };
  }
  return null;
}

export async function findRecordByMobileExternalIdFirebase(
  userId: string,
  kind: 'invoice' | 'expense',
  localId: string,
): Promise<{ id: string; kind: 'invoice' | 'expense'; isDeleted: boolean } | null> {
  if (!localId) return null;

  const u = users(userId);
  if (!u) return null;

  const collection = kind === 'invoice' ? 'invoices' : 'expenses';
  const sourceExternalId = `vega:${localId}`;
  const [mobileSnap, sourceSnap] = await Promise.all([
    u.collection(collection).where('mobileExternalId', '==', localId).limit(1).get(),
    u.collection(collection).where('sourceExternalId', '==', sourceExternalId).limit(1).get(),
  ]);

  const doc = !mobileSnap.empty ? mobileSnap.docs[0] : !sourceSnap.empty ? sourceSnap.docs[0] : null;
  if (!doc) return null;

  return {
    id: doc.id,
    kind,
    isDeleted: Boolean(doc.data().isDeleted),
  };
}
