/**
 * Reporting and review-queue queries for Firestore.
 */

import { listInvoicesFirebase } from './invoice-repository';
import { listExpensesFirebase } from './expense-repository';
import { type AnyData, users, toDate } from './shared';
import { isVatReportEligible } from '@/lib/vat/report-eligibility';
import { isSoftDeletedRecord } from '@/lib/records/soft-delete';

// ── Review queue ─────────────────────────────────────────────────────────────

export async function listNeedsReviewFirebase(userId: string) {
  const u = users(userId);
  if (!u) return { invoices: [], expenses: [] };

  const [invSnap, expSnap] = await Promise.all([
    u.collection('invoices').where('needsReview', '==', true).where('isDeleted', '==', false).orderBy('createdAt', 'desc').limit(200).get(),
    u.collection('expenses').where('needsReview', '==', true).where('isDeleted', '==', false).orderBy('createdAt', 'desc').limit(200).get(),
  ]);

  const mapDoc = (d: FirebaseFirestore.QueryDocumentSnapshot): AnyData => {
    const data = d.data();
    return {
      id: d.id,
      ...data,
      date: toDate(data.date).toISOString(),
      createdAt: toDate(data.createdAt).toISOString(),
    };
  };

  return {
    invoices: invSnap.docs.map(mapDoc),
    expenses: expSnap.docs.map(mapDoc),
  };
}

export async function countNeedsReviewFirebase(userId: string) {
  const u = users(userId);
  if (!u) return { invoices: 0, expenses: 0 };
  const [invSnap, expSnap] = await Promise.all([
    u.collection('invoices').where('needsReview', '==', true).where('isDeleted', '==', false).count().get(),
    u.collection('expenses').where('needsReview', '==', true).where('isDeleted', '==', false).count().get(),
  ]);
  return {
    invoices: invSnap.data().count,
    expenses: expSnap.data().count,
  };
}

// ── Soft-deleted records ──────────────────────────────────────────────────────

export async function listDeletedFirebase(userId: string) {
  const u = users(userId);
  if (!u) return { invoices: [], expenses: [] };

  const [invSnap, expSnap] = await Promise.all([
    u.collection('invoices').where('isDeleted', '==', true).orderBy('deletedAt', 'desc').limit(200).get(),
    u.collection('expenses').where('isDeleted', '==', true).orderBy('deletedAt', 'desc').limit(200).get(),
  ]);

  const mapDoc = (d: FirebaseFirestore.QueryDocumentSnapshot): AnyData => {
    const data = d.data();
    return {
      id: d.id,
      ...data,
      date: toDate(data.date).toISOString(),
      createdAt: toDate(data.createdAt).toISOString(),
      deletedAt: data.deletedAt ? toDate(data.deletedAt).toISOString() : null,
    };
  };

  return {
    invoices: invSnap.docs.map(mapDoc),
    expenses: expSnap.docs.map(mapDoc),
  };
}

export type DeletedTombstoneRecord = {
  id: string;
  sourceExternalId: string | null;
  mobileExternalId: string | null;
  fileChecksum: string | null;
};

export async function listDeletedRecordsSince(
  userId: string,
  collectionName: 'invoices' | 'expenses',
  since: Date | null,
): Promise<DeletedTombstoneRecord[]> {
  const u = users(userId);
  if (!u) return [];

  const toTombstone = (d: FirebaseFirestore.QueryDocumentSnapshot): DeletedTombstoneRecord => {
    const data = d.data();
    return {
      id: d.id,
      sourceExternalId: data.sourceExternalId ?? null,
      mobileExternalId: data.mobileExternalId ?? null,
      fileChecksum: data.fileChecksum ?? null,
    };
  };

  try {
    let q: FirebaseFirestore.Query = u.collection(collectionName).where('isDeleted', '==', true);
    if (since && !Number.isNaN(since.getTime())) {
      // Composite index: isDeleted ASC, updatedAt ASC
      q = q.where('updatedAt', '>=', since);
    }
    const snap = await q.get();
    return snap.docs.map(toTombstone);
  } catch (e: unknown) {
    // Index not yet created — fall back to full scan of deleted records
    if (e instanceof Error && e.message?.includes('index')) {
      const fallback = await u.collection(collectionName).where('isDeleted', '==', true).get();
      if (!since || Number.isNaN(since.getTime())) return fallback.docs.map(toTombstone);
      return fallback.docs
        .filter(d => {
          const updatedAt = d.data().updatedAt;
          if (!updatedAt) return true;
          const ts = updatedAt.toDate?.() ?? new Date(updatedAt);
          return ts >= since;
        })
        .map(toTombstone);
    }
    console.error(`[listDeletedRecordsSince] ${collectionName}:`, e);
    return [];
  }
}

export async function listDeletedIdsSince(
  userId: string,
  collectionName: 'invoices' | 'expenses',
  since: Date | null,
): Promise<string[]> {
  const records = await listDeletedRecordsSince(userId, collectionName, since);
  return records.map(r => r.id);
}

// ── Aggregate reports ─────────────────────────────────────────────────────────

export async function getMonthlyReportFromFirebase(userId: string, period: string) {
  const [{ invoices }, { expenses }] = await Promise.all([
    listInvoicesFirebase(userId, { period, page: 1, limit: 10000 }),
    listExpensesFirebase(userId, { period, page: 1, limit: 10000 }),
  ]);
  const reportInvoices = invoices.filter((inv: AnyData) => isVatReportEligible(inv, { kind: 'invoice' }));
  const reportExpenses = expenses.filter((exp: AnyData) => isVatReportEligible(exp, { kind: 'expense' }));

  const totalIncome = reportInvoices.reduce((sum: number, inv: AnyData) => sum + Number(inv.totalAmount || 0), 0);
  const vatIncome = reportInvoices.reduce((sum: number, inv: AnyData) => sum + Number(inv.vat || 0), 0);
  const whInv = reportInvoices.reduce((sum: number, inv: AnyData) => sum + Number(inv.withholdingTax || 0), 0);
  const whExp = reportExpenses.reduce((sum: number, exp: AnyData) => sum + Number(exp.withholdingTax || 0), 0);
  const withholdingTax = whInv + whExp;
  const totalExpenses = reportExpenses.reduce((sum: number, exp: AnyData) => sum + Number(exp.totalAmount || 0), 0);
  const vatExpenses = reportExpenses.reduce((sum: number, exp: AnyData) => sum + Number(exp.vat || 0), 0);

  return {
    summary: {
      period,
      totalIncome,
      totalExpenses,
      vatIncome,
      vatExpenses,
      withholdingTax,
      netProfit: totalIncome - totalExpenses - withholdingTax,
      vatToPay: vatIncome - vatExpenses,
    },
    invoices: reportInvoices
      .slice()
      .sort((a: AnyData, b: AnyData) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .map((inv: AnyData) => ({
        date: new Date(inv.date).toISOString().split('T')[0],
        sender: inv.senderName,
        total: inv.totalAmount,
        vat: inv.vat,
        withholdingTax: inv.withholdingTax || 0,
        invoiceNumber: inv.invoiceNumber || null,
        senderTaxId: inv.senderTaxId || null,
        link: inv.driveFileUrl || null,
      })),
    expenses: reportExpenses
      .slice()
      .sort((a: AnyData, b: AnyData) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .map((exp: AnyData) => ({
        date: new Date(exp.date).toISOString().split('T')[0],
        description: exp.description,
        total: exp.totalAmount,
        vat: exp.vat,
        invoiceNumber: exp.invoiceNumber || null,
        supplierTaxId: exp.supplierTaxId || null,
        link: exp.imageUrl || exp.driveFileId || null,
      })),
  };
}

export async function getAnnualTurnoverFirebase(userId: string, year: number) {
  const u = users(userId);
  if (!u) return 0;

  const startOfYear = new Date(Date.UTC(year, 0, 1));
  const endOfYear = new Date(Date.UTC(year + 1, 0, 1));

  const snap = await u.collection('invoices')
    .where('date', '>=', startOfYear)
    .where('date', '<', endOfYear)
    .get();

  let total = 0;
  snap.docs.forEach(doc => {
    const data = doc.data();
    if (!isSoftDeletedRecord(data)) {
      total += Number(data.totalAmount || 0);
    }
  });

  return total;
}

export async function getInvoiceAgingFirebase(userId: string) {
  const u = users(userId);
  if (!u) return { pendingInvoicesCount: 0, pendingInvoicesTotal: 0, overdueInvoicesCount: 0, overdueInvoicesTotal: 0 };
  const now = new Date();

  const snapshot = await u
    .collection('invoices')
    .where('paymentStatus', '==', 'pending')
    .where('isDeleted', '==', false)
    .get();

  let pendingInvoicesCount = 0;
  let pendingInvoicesTotal = 0;
  let overdueInvoicesCount = 0;
  let overdueInvoicesTotal = 0;

  snapshot.forEach(doc => {
    const data = doc.data();
    if (data.deletedAt) return;

    const total = data.totalAmount || 0;
    const dueDate = data.dueDate?.toDate ? data.dueDate.toDate() : (data.dueDate ? new Date(data.dueDate) : null);

    pendingInvoicesCount++;
    pendingInvoicesTotal += total;

    if (dueDate && dueDate < now) {
      overdueInvoicesCount++;
      overdueInvoicesTotal += total;
    }
  });

  return { pendingInvoicesCount, pendingInvoicesTotal, overdueInvoicesCount, overdueInvoicesTotal };
}
