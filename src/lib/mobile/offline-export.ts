import { listAllScanJobDocsForUser } from '@/lib/firebase/firestore-repository';
import {
  getSettingsFirebase,
  listExpensesFirebase,
  listInvoicesFirebase,
} from '@/lib/firebase/app-data';

type JsonRecord = Record<string, unknown>;

export type MobileOfflineExport = {
  schemaVersion: 1;
  source: 'auto-invoice-web';
  exportedAt: string;
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
  };
  settings: JsonRecord | null;
  taxSessions: JsonRecord[];
  invoices: JsonRecord[];
  expenses: JsonRecord[];
  scanJobs: JsonRecord[];
};

function serializeRecord<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_key, nested) => {
      if (nested instanceof Date) {
        return nested.toISOString();
      }
      return nested;
    }),
  ) as T;
}

async function buildFirestoreExport(user: MobileOfflineExport['user']): Promise<MobileOfflineExport> {
  // Use the Firestore admin SDK directly to avoid the 100K in-memory load via listInvoicesFirebase.
  // We stream all non-deleted records in one query per collection.
  const firestore = (await import('@/lib/firebase/admin')).getFirebaseAdminFirestore();

  let invoices: JsonRecord[] = [];
  let expenses: JsonRecord[] = [];

  if (firestore) {
    const u = firestore.collection('users').doc(user.id);
    const [invSnap, expSnap] = await Promise.all([
      u.collection('invoices').where('isDeleted', '==', false).get(),
      u.collection('expenses').where('isDeleted', '==', false).get(),
    ]);
    invoices = invSnap.docs.map((d) => serializeRecord({ id: d.id, ...d.data() }));
    expenses = expSnap.docs.map((d) => serializeRecord({ id: d.id, ...d.data() }));
  } else {
    const pageSize = 500;
    let page = 1;
    for (;;) {
      const result = await listInvoicesFirebase(user.id, { period: null, page, limit: pageSize });
      invoices.push(...serializeRecord(result.invoices as JsonRecord[]));
      if (invoices.length >= result.total || result.invoices.length < pageSize) break;
      page += 1;
    }
    page = 1;
    for (;;) {
      const result = await listExpensesFirebase(user.id, { period: null, page, limit: pageSize });
      expenses.push(...serializeRecord(result.expenses as JsonRecord[]));
      if (expenses.length >= result.total || result.expenses.length < pageSize) break;
      page += 1;
    }
  }

  const [settings, scanJobs] = await Promise.all([
    getSettingsFirebase(user.id),
    listAllScanJobDocsForUser(user.id).catch(() => []),
  ]);

  return {
    schemaVersion: 1,
    source: 'auto-invoice-web',
    exportedAt: new Date().toISOString(),
    user,
    settings: serializeRecord((settings as JsonRecord | null) ?? null),
    taxSessions: [],
    invoices,
    expenses,
    scanJobs: serializeRecord(scanJobs.map((row) => ({ id: row.id, ...row.data })) as JsonRecord[]),
  };
}

export async function buildMobileOfflineExport(user: MobileOfflineExport['user']): Promise<MobileOfflineExport> {
  return buildFirestoreExport(user);
}
