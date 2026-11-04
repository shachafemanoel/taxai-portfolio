/**
 * Bank transaction CRUD for Firestore.
 */

import { type AnyData, users, toDate } from './shared';

export async function listBankTransactionsFirebase(
  userId: string,
  params: { status?: string | null; page: number; limit: number; dateFrom?: string | null; dateTo?: string | null },
) {
  const u = users(userId);
  if (!u) return { transactions: [], total: 0 };

  let baseQuery: FirebaseFirestore.Query = u.collection('bankTransactions').where('isDeleted', '==', false);
  if (params.status) {
    baseQuery = baseQuery.where('status', '==', params.status);
  }
  if (params.dateFrom) {
    baseQuery = baseQuery.where('transactionDate', '>=', new Date(params.dateFrom));
  }
  if (params.dateTo) {
    baseQuery = baseQuery.where('transactionDate', '<=', new Date(params.dateTo));
  }
  const orderedQuery = baseQuery.orderBy('transactionDate', 'desc');

  const [countSnap, pageSnap] = await Promise.all([
    orderedQuery.count().get(),
    orderedQuery.offset((params.page - 1) * params.limit).limit(params.limit).get(),
  ]);

  const total = countSnap.data().count;
  const transactions = pageSnap.docs.map((doc) => {
    const x = doc.data();
    return {
      id: doc.id,
      ...x,
      transactionDate: toDate(x.transactionDate).toISOString(),
      createdAt: toDate(x.createdAt).toISOString(),
      updatedAt: toDate(x.updatedAt || x.createdAt).toISOString(),
    };
  });

  return { transactions, total };
}

export async function createBankTransactionFirebase(userId: string, data: AnyData) {
  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');
  const ref = u.collection('bankTransactions').doc();
  const now = new Date();
  const tx = {
    id: ref.id,
    userId,
    description: String(data.description || ''),
    merchantName: data.merchantName || null,
    amount: Number(data.amount || 0),
    currency: data.currency || 'ILS',
    transactionDate: toDate(data.transactionDate),
    cardLastFour: data.cardLastFour || null,
    bankSource: data.bankSource || null,
    category: data.category || null,
    status: data.status || 'unmatched',
    matchedExpenseId: data.matchedExpenseId || null,
    matchScore: data.matchScore != null ? Number(data.matchScore) : null,
    rawData: data.rawData || null,
    createdAt: now,
    updatedAt: now,
    isDeleted: false,
  };
  await ref.set(tx);
  return {
    ...tx,
    transactionDate: tx.transactionDate.toISOString(),
    createdAt: tx.createdAt.toISOString(),
    updatedAt: tx.updatedAt.toISOString(),
  };
}

export async function updateBankTransactionFirebase(userId: string, id: string, data: AnyData) {
  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');
  const ref = u.collection('bankTransactions').doc(id);
  const patch: AnyData = { updatedAt: new Date() };
  for (const key of ['status', 'matchedExpenseId', 'category', 'merchantName']) {
    if (data[key] !== undefined) patch[key] = data[key];
  }
  if (data.matchScore !== undefined) patch.matchScore = data.matchScore === null ? null : Number(data.matchScore);
  await ref.set(patch, { merge: true });
  const snap = await ref.get();
  if (!snap.exists) return null;
  const tx = { id: snap.id, ...snap.data() } as AnyData;
  return {
    ...tx,
    transactionDate: toDate(tx.transactionDate).toISOString(),
    createdAt: toDate(tx.createdAt).toISOString(),
    updatedAt: toDate(tx.updatedAt).toISOString(),
  };
}

export async function deleteBankTransactionFirebase(userId: string, id: string) {
  const u = users(userId);
  if (!u) return false;
  await u.collection('bankTransactions').doc(id).delete();
  return true;
}

export async function countUnmatchedBankTransactionsFirebase(userId: string) {
  const u = users(userId);
  if (!u) return 0;
  const snap = await u.collection('bankTransactions').where('status', '==', 'unmatched').count().get();
  return snap.data().count;
}
