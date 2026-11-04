import { db } from '@/lib/firebase/shared';
import type { DocumentRecord, DocumentStatus, DuplicateStatus } from './document-record';

function toISO(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (typeof (value as any)?.toDate === 'function') return (value as any).toDate().toISOString();
  return String(value);
}

function docCollection(userId: string) {
  const firestore = db();
  if (!firestore) throw new Error('Firestore not initialized');
  return firestore.collection('users').doc(userId).collection('documents');
}

function fromFirestore(id: string, data: Record<string, unknown>): DocumentRecord {
  return {
    id,
    userId: String(data.userId ?? ''),
    source: (data.source as DocumentRecord['source']) ?? 'gmail',
    documentType: (data.documentType as DocumentRecord['documentType']) ?? 'unknown',
    status: (data.status as DocumentRecord['status']) ?? 'imported',
    period: String(data.period ?? ''),
    emailMessageId: data.emailMessageId ? String(data.emailMessageId) : undefined,
    senderEmail: data.senderEmail ? String(data.senderEmail) : undefined,
    receivedAt: data.receivedAt ? toISO(data.receivedAt) : undefined,
    fileName: String(data.fileName ?? ''),
    filePath: String(data.filePath ?? ''),
    fileHash: String(data.fileHash ?? ''),
    documentNumber: data.documentNumber ? String(data.documentNumber) : undefined,
    relatedDocumentNumber: data.relatedDocumentNumber ? String(data.relatedDocumentNumber) : undefined,
    issuedAt: data.issuedAt ? toISO(data.issuedAt) : undefined,
    issuerName: data.issuerName ? String(data.issuerName) : undefined,
    issuerTaxId: data.issuerTaxId ? String(data.issuerTaxId) : undefined,
    receiverName: data.receiverName ? String(data.receiverName) : undefined,
    receiverTaxId: data.receiverTaxId ? String(data.receiverTaxId) : undefined,
    subtotal: data.subtotal != null ? Number(data.subtotal) : undefined,
    vatRate: data.vatRate != null ? Number(data.vatRate) : undefined,
    vatAmount: data.vatAmount != null ? Number(data.vatAmount) : undefined,
    total: data.total != null ? Number(data.total) : undefined,
    currency: data.currency ? String(data.currency) : undefined,
    withholdingTaxRate: data.withholdingTaxRate != null ? Number(data.withholdingTaxRate) : undefined,
    withholdingTaxAmount: data.withholdingTaxAmount != null ? Number(data.withholdingTaxAmount) : undefined,
    netPayment: data.netPayment != null ? Number(data.netPayment) : undefined,
    confidence: Number(data.confidence ?? 0),
    extractionSource: (data.extractionSource as DocumentRecord['extractionSource']) ?? 'gemini',
    duplicateStatus: data.duplicateStatus ? (data.duplicateStatus as DuplicateStatus) : undefined,
    matchedDocumentId: data.matchedDocumentId ? String(data.matchedDocumentId) : undefined,
    notes: data.notes ? String(data.notes) : undefined,
    createdAt: toISO(data.createdAt),
    updatedAt: toISO(data.updatedAt),
  };
}

export async function createDocument(
  userId: string,
  doc: Omit<DocumentRecord, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<DocumentRecord> {
  const col = docCollection(userId);
  const ref = col.doc();
  const now = new Date().toISOString();
  const data = { ...doc, createdAt: now, updatedAt: now };
  await ref.set(data);
  return { id: ref.id, ...data };
}

export async function getDocument(userId: string, docId: string): Promise<DocumentRecord | null> {
  const snap = await docCollection(userId).doc(docId).get();
  if (!snap.exists) return null;
  return fromFirestore(snap.id, snap.data() as Record<string, unknown>);
}

export async function listDocuments(
  userId: string,
  period?: string | null,
  status?: DocumentStatus | null,
): Promise<DocumentRecord[]> {
  const col = docCollection(userId);
  let query: FirebaseFirestore.Query = col;
  if (period) {
    query = query.where('period', '==', period);
  }
  if (status) {
    query = query.where('status', '==', status);
  }
  query = query.orderBy('createdAt', 'desc');
  const snap = await query.get();
  return snap.docs.map((d) => fromFirestore(d.id, d.data() as Record<string, unknown>));
}

/** Query all documents with a specific status, optionally filtered by period. */
export async function listDocumentsByStatus(
  userId: string,
  status: DocumentStatus,
  period?: string | null,
  limit = 200,
): Promise<DocumentRecord[]> {
  const col = docCollection(userId);
  let query: FirebaseFirestore.Query = col.where('status', '==', status);
  if (period) {
    query = query.where('period', '==', period);
  }
  query = query.orderBy('createdAt', 'asc').limit(limit);
  const snap = await query.get();
  return snap.docs.map((d) => fromFirestore(d.id, d.data() as Record<string, unknown>));
}

export async function updateDocument(
  userId: string,
  docId: string,
  patch: Partial<Omit<DocumentRecord, 'id' | 'userId' | 'createdAt'>>,
): Promise<DocumentRecord> {
  const ref = docCollection(userId).doc(docId);
  const now = new Date().toISOString();
  await ref.update({ ...patch, updatedAt: now });
  const updated = await ref.get();
  return fromFirestore(updated.id, updated.data() as Record<string, unknown>);
}

export async function findByHash(userId: string, fileHash: string): Promise<DocumentRecord | null> {
  const snap = await docCollection(userId).where('fileHash', '==', fileHash).limit(1).get();
  if (snap.empty) return null;
  const d = snap.docs[0];
  return fromFirestore(d.id, d.data() as Record<string, unknown>);
}

export async function findByEmailAndAttachment(
  userId: string,
  emailMessageId: string,
  fileName: string,
): Promise<DocumentRecord | null> {
  const snap = await docCollection(userId)
    .where('emailMessageId', '==', emailMessageId)
    .where('fileName', '==', fileName)
    .limit(1)
    .get();
  if (snap.empty) return null;
  const d = snap.docs[0];
  return fromFirestore(d.id, d.data() as Record<string, unknown>);
}

export async function findByIssuerAndDocNumber(
  userId: string,
  issuerTaxId: string,
  documentNumber: string,
): Promise<DocumentRecord | null> {
  const snap = await docCollection(userId)
    .where('issuerTaxId', '==', issuerTaxId)
    .where('documentNumber', '==', documentNumber)
    .limit(1)
    .get();
  if (snap.empty) return null;
  const d = snap.docs[0];
  return fromFirestore(d.id, d.data() as Record<string, unknown>);
}

export async function countByPeriodAndStatus(
  userId: string,
  period: string,
): Promise<Record<string, number>> {
  const snap = await docCollection(userId).where('period', '==', period).get();
  const counts: Record<string, number> = {};
  for (const doc of snap.docs) {
    const data = doc.data();
    const type = String(data.documentType ?? 'unknown');
    const status = String(data.status ?? 'imported');
    counts[type] = (counts[type] ?? 0) + 1;
    counts[`status_${status}`] = (counts[`status_${status}`] ?? 0) + 1;
  }
  return counts;
}
