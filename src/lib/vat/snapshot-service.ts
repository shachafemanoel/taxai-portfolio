import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import { isFirebaseDataSource } from '@/lib/runtime-config';
import { randomUUID } from 'node:crypto';

// VAT config version reflects the active VAT rate
// Update this when VAT rate changes (e.g. 2025-v1 = 18%)
const VAT_CONFIG_VERSION = '2025-v1';

export interface VatReportSnapshotParams {
  userId: string;
  taxSessionId?: string | null;
  period: string;        // "2025-01" or "2025-01-02" for bimonthly
  periodStart: string;   // ISO date string
  periodEnd: string;     // ISO date string
  includedInvoiceIds: string[];
  includedExpenseIds: string[];
  outputVat: number;
  inputVat: number;
  netVat: number;
  totalIncome: number;
  totalExpenses: number;
}

export interface VatReportSnapshot extends VatReportSnapshotParams {
  id: string;
  generatedAt: string;
  vatConfigVersion: string;
  source: 'firestore' | 'prisma';
  // Only `status` is mutable after creation
  status: 'draft' | 'ready' | 'submitted';
}

function snapshotsCollection(userId: string) {
  const firestore = getFirebaseAdminFirestore();
  if (!firestore) throw new Error('Firestore not available');
  return firestore.collection('users').doc(userId).collection('vatReportSnapshots');
}

export async function saveVatReportSnapshot(params: VatReportSnapshotParams): Promise<string> {
  const id = randomUUID();
  const snapshot: VatReportSnapshot = {
    ...params,
    id,
    generatedAt: new Date().toISOString(),
    vatConfigVersion: VAT_CONFIG_VERSION,
    source: isFirebaseDataSource() ? 'firestore' : 'prisma',
    status: 'draft',
  };

  const col = snapshotsCollection(params.userId);
  await col.doc(id).set(snapshot);
  return id;
}

export async function getVatReportSnapshot(userId: string, snapshotId: string): Promise<VatReportSnapshot | null> {
  const col = snapshotsCollection(userId);
  const snap = await col.doc(snapshotId).get();
  if (!snap.exists) return null;
  return snap.data() as VatReportSnapshot;
}

export async function listVatReportSnapshots(userId: string, period?: string): Promise<VatReportSnapshot[]> {
  const col = snapshotsCollection(userId);
  let q: FirebaseFirestore.Query = col.orderBy('generatedAt', 'desc').limit(50);
  if (period) {
    q = col.where('period', '==', period).orderBy('generatedAt', 'desc').limit(20);
  }
  const snap = await q.get();
  return snap.docs.map(d => d.data() as VatReportSnapshot);
}

// Only `status` may change after creation. Fields are immutable.
export async function markVatReportSnapshotSubmitted(userId: string, snapshotId: string): Promise<void> {
  const col = snapshotsCollection(userId);
  const ref = col.doc(snapshotId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error(`VatReportSnapshot ${snapshotId} not found`);
  const current = snap.data() as VatReportSnapshot;
  if (current.status === 'submitted') return; // idempotent
  await ref.update({ status: 'submitted' });
}
