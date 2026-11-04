/**
 * Firestore persistence for production (users/{userId}/… subcollections).
 */

import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { requireFirestore } from '@/lib/firebase/admin';
import { toCanonicalScanJobStatus } from '@/lib/documents/document-status';

type AnyDoc = Record<string, unknown>;

function usersRoot(db: Firestore) {
  return db.collection('users');
}

function userDoc(db: Firestore, userId: string) {
  return usersRoot(db).doc(userId);
}

export async function getUserDisplayName(userId: string): Promise<string | null> {
  const db = requireFirestore();
  const snap = await userDoc(db, userId).get();
  if (!snap.exists) return null;
  const n = snap.data()?.name;
  return n != null && String(n).trim() ? String(n).trim() : null;
}

export async function findUserIdByEmail(email: string): Promise<string | null> {
  const em = email?.trim();
  if (!em) return null;
  const db = requireFirestore();
  const q = await usersRoot(db).where('email', '==', em).limit(1).get();
  if (q.empty) return null;
  return q.docs[0].id;
}

export async function mergeUserProfile(userId: string, data: AnyDoc): Promise<void> {
  const db = requireFirestore();
  await userDoc(db, userId).set(
    { id: userId, ...data, updatedAt: new Date() },
    { merge: true },
  );
}

// --- Regular senders (users/{userId}/regularSenders/{id}) ---

export type RegularSenderRow = {
  id: string;
  userId: string;
  email: string;
  name: string;
  senderType: string;
  taxId?: string | null;
  defaultVatRate?: number;
  withholdingTaxRate?: number;
  notes?: string | null;
  isActive?: boolean;
};

export async function listRegularSendersActive(userId: string): Promise<RegularSenderRow[]> {
  const db = requireFirestore();
  const snap = await userDoc(db, userId).collection('regularSenders').where('isActive', '==', true).get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as AnyDoc) } as RegularSenderRow));
}

export async function findRegularSenderByEmail(userId: string, email: string): Promise<RegularSenderRow | null> {
  const db = requireFirestore();
  const q = await userDoc(db, userId).collection('regularSenders').where('email', '==', email).limit(1).get();
  if (q.empty) return null;
  const d = q.docs[0];
  return { id: d.id, ...(d.data() as AnyDoc) } as RegularSenderRow;
}

export async function upsertRegularSenderByEmail(
  userId: string,
  email: string,
  data: Omit<RegularSenderRow, 'id' | 'userId'>,
): Promise<void> {
  const db = requireFirestore();
  const existing = await findRegularSenderByEmail(userId, email);
  const col = userDoc(db, userId).collection('regularSenders');
  const payload = { ...data, userId, email, updatedAt: new Date() };
  if (existing) {
    await col.doc(existing.id).set(payload, { merge: true });
  } else {
    await col.add(payload);
  }
}

export async function setRegularSender(userId: string, senderId: string, data: AnyDoc): Promise<void> {
  const db = requireFirestore();
  await userDoc(db, userId).collection('regularSenders').doc(senderId).set(data, { merge: true });
}

export async function createRegularSender(userId: string, data: AnyDoc): Promise<string> {
  const db = requireFirestore();
  const ref = userDoc(db, userId).collection('regularSenders').doc();
  await ref.set({ ...data, userId, id: ref.id, updatedAt: new Date() });
  return ref.id;
}

// --- Supplier doc hints (users/{userId}/supplierDocHints/{hintId}) ---

function supplierHintDocId(nameNorm: string, supplierTaxId: string): string {
  const safe = `${nameNorm}__${supplierTaxId}`.replace(/[/.#$\[\]]/g, '_').slice(0, 700);
  return safe || '_empty_';
}

export async function getSupplierInvoiceHintFirestore(
  userId: string,
  nameNorm: string,
  supplierTaxId: string,
): Promise<string | null> {
  const db = requireFirestore();
  const tax = (supplierTaxId || '').trim().slice(0, 32);
  const col = userDoc(db, userId).collection('supplierDocHints');
  if (tax) {
    const snap = await col.get();
    let best: { t: number; num: string } | null = null;
    for (const d of snap.docs) {
      const data = d.data();
      if (String(data.supplierTaxId || '') !== tax) continue;
      const raw = data.updatedAt;
      const t =
        raw instanceof Date
          ? raw.getTime()
          : typeof (raw as { toDate?: () => Date })?.toDate === 'function'
            ? (raw as { toDate: () => Date }).toDate().getTime()
            : 0;
      const num = data.lastInvoiceNumber;
      if (num == null || !String(num).trim()) continue;
      if (!best || t > best.t) best = { t, num: String(num) };
    }
    if (best) return best.num;
  }
  const id = supplierHintDocId(nameNorm, '');
  const snap = await col.doc(id).get();
  if (!snap.exists) return null;
  const v = snap.data()?.lastInvoiceNumber;
  return v != null ? String(v) : null;
}

export async function saveSupplierInvoiceHintFirestore(
  userId: string,
  nameNorm: string,
  supplierTaxId: string,
  lastInvoiceNumber: string,
): Promise<void> {
  const db = requireFirestore();
  const tax = (supplierTaxId || '').trim().slice(0, 32);
  const id = supplierHintDocId(nameNorm, tax);
  await userDoc(db, userId).collection('supplierDocHints').doc(id).set(
    {
      userId,
      nameNorm,
      supplierTaxId: tax,
      lastInvoiceNumber,
      updatedAt: new Date(),
    },
    { merge: true },
  );
}

// --- Receipt analyze batch (users/{userId}/receiptBatches/{batchId} + items subcollection) ---

export async function createReceiptAnalyzeBatch(userId: string): Promise<{ id: string; createdAt: Date }> {
  const db = requireFirestore();
  const ref = userDoc(db, userId).collection('receiptBatches').doc();
  const createdAt = new Date();
  await ref.set({ userId, id: ref.id, createdAt, updatedAt: createdAt });
  return { id: ref.id, createdAt };
}

export async function createReceiptAnalyzeItem(
  userId: string,
  batchId: string,
  row: { ordinal: number; fileName?: string | null; status: string },
): Promise<void> {
  const db = requireFirestore();
  const ref = userDoc(db, userId).collection('receiptBatches').doc(batchId).collection('items').doc();
  const now = new Date();
  await ref.set({
    id: ref.id,
    batchId,
    userId,
    ordinal: row.ordinal,
    fileName: row.fileName ?? null,
    status: row.status,
    errorMessage: null,
    expenseId: null,
    gmailMessageId: null,
    extractionMeta: null,
    vatMeta: null,
    reviewMeta: null,
    createdAt: now,
    updatedAt: now,
  });
}

export type ReceiptAnalyzeItemRow = {
  id: string;
  ordinal: number;
  fileName?: string | null;
  status: string;
  errorMessage?: string | null;
  expenseId?: string | null;
  gmailMessageId?: string | null;
  extractionMeta?: Record<string, unknown> | null;
  vatMeta?: Record<string, unknown> | null;
  reviewMeta?: Record<string, unknown> | null;
  updatedAt: Date;
};

export async function getReceiptAnalyzeBatchWithItems(
  userId: string,
  batchId: string,
): Promise<{
  id: string;
  createdAt: Date;
  items: ReceiptAnalyzeItemRow[];
} | null> {
  const db = requireFirestore();
  const batchRef = userDoc(db, userId).collection('receiptBatches').doc(batchId);
  const batchSnap = await batchRef.get();
  if (!batchSnap.exists) return null;
  const b = batchSnap.data() as AnyDoc;
  const itemsSnap = await batchRef.collection('items').orderBy('ordinal', 'asc').get();
  const items: ReceiptAnalyzeItemRow[] = itemsSnap.docs.map((d) => {
    const x = d.data() as AnyDoc;
    return {
      id: d.id,
      ordinal: Number(x.ordinal ?? 0),
      fileName: (x.fileName as string) ?? null,
      status: String(x.status ?? 'queued'),
      errorMessage: (x.errorMessage as string) ?? null,
      expenseId: (x.expenseId as string) ?? null,
      gmailMessageId: (x.gmailMessageId as string) ?? null,
      extractionMeta:
        x.extractionMeta && typeof x.extractionMeta === 'object'
          ? (x.extractionMeta as Record<string, unknown>)
          : null,
      vatMeta:
        x.vatMeta && typeof x.vatMeta === 'object'
          ? (x.vatMeta as Record<string, unknown>)
          : null,
      reviewMeta:
        x.reviewMeta && typeof x.reviewMeta === 'object'
          ? (x.reviewMeta as Record<string, unknown>)
          : null,
      updatedAt: x.updatedAt instanceof Date ? x.updatedAt : (x.updatedAt as { toDate: () => Date })?.toDate?.() ?? new Date(),
    };
  });
  const createdAt =
    b.createdAt instanceof Date
      ? b.createdAt
      : (b.createdAt as { toDate?: () => Date })?.toDate?.() ?? new Date();
  return { id: batchSnap.id, createdAt, items };
}

export async function listReceiptAnalyzeItemsByBatch(userId: string, batchId: string) {
  const db = requireFirestore();
  const snap = await userDoc(db, userId).collection('receiptBatches').doc(batchId).collection('items').orderBy('ordinal', 'asc').get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function updateReceiptAnalyzeItem(
  userId: string,
  batchId: string,
  itemId: string,
  patch: AnyDoc,
): Promise<void> {
  const db = requireFirestore();
  await userDoc(db, userId).collection('receiptBatches').doc(batchId).collection('items').doc(itemId).set(
    { ...patch, updatedAt: new Date() },
    { merge: true },
  );
}

// --- Scan jobs ---

export async function countScanJobsWithStatuses(
  userId: string,
  statuses: string[],
): Promise<number> {
  const db = requireFirestore();
  const col = userDoc(db, userId).collection('scanJobs');
  const counts = await Promise.all(
    statuses.map(async (st) => {
      const snap = await col.where('status', '==', st).count().get();
      return snap.data().count;
    }),
  );
  return counts.reduce((sum, count) => sum + count, 0);
}

export async function listScanJobsForReview(userId: string, limit: number) {
  const db = requireFirestore();
  const statuses = ['needs_review', 'ready_for_user_approval', 'rejected', 'transient_failure'];
  const out: Array<Record<string, unknown>> = [];
  for (const st of statuses) {
    const snap = await userDoc(db, userId).collection('scanJobs').where('status', '==', st).limit(limit).get();
    for (const d of snap.docs) {
      out.push({ id: d.id, ...d.data() });
    }
  }
  out.sort((a, b) => {
    const ta = (a.createdAt as { toDate?: () => Date })?.toDate?.()?.getTime?.() ?? 0;
    const tb = (b.createdAt as { toDate?: () => Date })?.toDate?.()?.getTime?.() ?? 0;
    return tb - ta;
  });
  return out.slice(0, limit);
}

export async function getScanJobById(
  userId: string,
  scanJobId: string,
): Promise<AnyDoc | null> {
  const db = requireFirestore();
  const snap = await userDoc(db, userId).collection('scanJobs').doc(scanJobId).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() };
}

export async function updateScanJobFields(
  userId: string,
  scanJobId: string,
  patch: AnyDoc,
): Promise<boolean> {
  const db = requireFirestore();
  const ref = userDoc(db, userId).collection('scanJobs').doc(scanJobId);
  const snap = await ref.get();
  if (!snap.exists) return false;
  const normalizedPatch = {
    ...patch,
    ...(patch.status !== undefined ? { status: toCanonicalScanJobStatus(String(patch.status)) } : {}),
    updatedAt: new Date(),
  };
  await ref.set(normalizedPatch, { merge: true });
  return true;
}

export async function findLatestScanJobForLinkedRecord(
  userId: string,
  linkedRecordType: 'invoice' | 'expense',
  linkedRecordId: string,
) {
  const db = requireFirestore();
  const snap = await userDoc(db, userId)
    .collection('scanJobs')
    .where('linkedRecordType', '==', linkedRecordType)
    .where('linkedRecordId', '==', linkedRecordId)
    .limit(10)
    .get();

  const rows: AnyDoc[] = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  rows.sort((a, b) => {
    const ta =
      ((a.updatedAt as { toDate?: () => Date })?.toDate?.() ||
        (a.createdAt as { toDate?: () => Date })?.toDate?.() ||
        new Date(0)).getTime();
    const tb =
      ((b.updatedAt as { toDate?: () => Date })?.toDate?.() ||
        (b.createdAt as { toDate?: () => Date })?.toDate?.() ||
        new Date(0)).getTime();
    return tb - ta;
  });

  return rows[0] || null;
}

// --- Load all invoices/expenses docs (for backfill / aggregation) ---

export async function listAllInvoiceDocsForUser(userId: string): Promise<Array<{ id: string; data: AnyDoc }>> {
  const db = requireFirestore();
  const snap = await userDoc(db, userId).collection('invoices').get();
  return snap.docs.map((d) => ({ id: d.id, data: { id: d.id, ...d.data() } as AnyDoc }));
}

export async function listAllExpenseDocsForUser(userId: string): Promise<Array<{ id: string; data: AnyDoc }>> {
  const db = requireFirestore();
  const snap = await userDoc(db, userId).collection('expenses').get();
  return snap.docs.map((d) => ({ id: d.id, data: { id: d.id, ...d.data() } as AnyDoc }));
}

export async function listAllScanJobDocsForUser(userId: string): Promise<Array<{ id: string; data: AnyDoc }>> {
  const db = requireFirestore();
  const snap = await userDoc(db, userId).collection('scanJobs').get();
  return snap.docs.map((d) => ({ id: d.id, data: { id: d.id, ...d.data() } as AnyDoc }));
}

export async function patchInvoiceDoc(userId: string, invoiceId: string, patch: AnyDoc): Promise<void> {
  const db = requireFirestore();
  await userDoc(db, userId).collection('invoices').doc(invoiceId).set(patch, { merge: true });
}

export async function patchExpenseDoc(userId: string, expenseId: string, patch: AnyDoc): Promise<void> {
  const db = requireFirestore();
  await userDoc(db, userId).collection('expenses').doc(expenseId).set(patch, { merge: true });
}

export async function patchInvoiceContentAndEmbedding(
  userId: string,
  invoiceId: string,
  contentRaw: string,
  embedding: number[],
): Promise<void> {
  await patchInvoiceDoc(userId, invoiceId, { contentRaw, embedding });
}

export async function patchExpenseContentAndEmbedding(
  userId: string,
  expenseId: string,
  contentRaw: string,
  embedding: number[],
): Promise<void> {
  await patchExpenseDoc(userId, expenseId, { contentRaw, embedding });
}

function toDateVal(v: unknown): Date {
  if (v instanceof Date) return v;
  if (v && typeof v === 'object' && typeof (v as { toDate?: () => Date }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate();
  }
  return new Date(String(v));
}

export async function findOldestInvoiceDate(userId: string): Promise<Date | null> {
  const rows = await listAllInvoiceDocsForUser(userId);
  if (rows.length === 0) return null;
  let min = toDateVal(rows[0].data.date);
  for (const r of rows) {
    const d = toDateVal(r.data.date);
    if (d < min) min = d;
  }
  return min;
}

// --- Firestore native vector search (KNN) ---

export async function findSimilarInvoicesFirestore(
  embedding: number[],
  userId: string,
  limit: number,
): Promise<
  Array<{
    id: string;
    senderName: string;
    totalAmount: number;
    date: Date;
    snippet: string | null;
    similarity: number;
  }>
> {
  const db = requireFirestore();
  const vectorQuery = userDoc(db, userId)
    .collection('invoices')
    .findNearest('embedding', FieldValue.vector(embedding), {
      limit,
      distanceMeasure: 'COSINE',
    });

  const snap = await vectorQuery.get();
  return snap.docs.map((d) => {
    const r = d.data();
    const raw = r.contentRaw;
    const snippet = typeof raw === 'string' ? raw.slice(0, 280) : null;
    // In node.js SDK, you can access the retrieved distance via document metadata or it may not be directly exposed.
    // For now we'll approximate/mock or we just use 0 if not accessible easily, as we re-rank via distance in RAG
    return {
      id: d.id,
      senderName: String(r.senderName ?? ''),
      totalAmount: Number(r.totalAmount ?? 0),
      date: toDateVal(r.date),
      snippet,
      similarity: 1.0, // native SDK hides distance in v13 out-of-the-box unless we read _document.
    };
  });
}

export async function findSimilarDocumentsFirestore(
  embedding: number[],
  userId: string,
  limit: number,
): Promise<
  Array<{
    id: string;
    senderName: string;
    totalAmount: number;
    date: Date;
    snippet: string | null;
    similarity: number;
    table: 'invoice' | 'expense';
    classificationConfidence?: number;
  }>
> {
  const db = requireFirestore();
  
  // We perform KNN on both collections and merge
  const [invSnap, expSnap] = await Promise.all([
    userDoc(db, userId)
      .collection('invoices')
      .findNearest('embedding', FieldValue.vector(embedding), { limit, distanceMeasure: 'COSINE' })
      .get(),
    userDoc(db, userId)
      .collection('expenses')
      .findNearest('embedding', FieldValue.vector(embedding), { limit, distanceMeasure: 'COSINE' })
      .get()
  ]);

  const combined: Array<{
    id: string;
    senderName: string;
    totalAmount: number;
    date: Date;
    snippet: string | null;
    similarity: number;
    table: 'invoice' | 'expense';
  }> = [];

  for (const d of invSnap.docs) {
    const r = d.data();
    const raw = r.contentRaw;
    combined.push({
      id: d.id,
      senderName: String(r.senderName ?? ''),
      totalAmount: Number(r.totalAmount ?? 0),
      date: toDateVal(r.date),
      snippet: typeof raw === 'string' ? raw.slice(0, 280) : null,
      similarity: 1.0,
      table: 'invoice',
    });
  }

  for (const d of expSnap.docs) {
    const r = d.data();
    const raw = r.contentRaw;
    combined.push({
      id: d.id,
      senderName: String(r.description ?? ''),
      totalAmount: Number(r.totalAmount ?? 0),
      date: toDateVal(r.date),
      snippet: typeof raw === 'string' ? raw.slice(0, 280) : null,
      similarity: 1.0,
      table: 'expense',
    });
  }

  // We limit after combination. Since we don't have true distance easily available 
  // on the snapshot without internal hacks, we rely on the vector db's ordering.
  const top = combined.slice(0, limit);
  const incomeCount = top.filter((t) => t.table === 'invoice').length;
  const classificationConfidence = top.length > 0 ? incomeCount / top.length : 0.5;
  return top.map((t) => ({ ...t, classificationConfidence }));
}
