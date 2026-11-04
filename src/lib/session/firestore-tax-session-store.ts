import { requireFirestore } from '@/lib/firebase/admin';
import { SessionStatusConflictError } from '@/lib/session/session-errors';
import type { TaxSessionStatus } from '@/lib/types/domain';

export interface FirestoreTaxSessionRecord {
  id: string;
  userId: string;
  businessId: string;
  taxYear: number;
  periodType: string;
  periodStart: Date;
  periodEnd: Date;
  status: TaxSessionStatus;
  label: string | null;
  createdAt: Date;
  updatedAt: Date;
  lockedAt: Date | null;
  closedAt: Date | null;
  draftSnapshotId?: string | null;
  approvedSnapshotId?: string | null;
  approvedAt?: Date | null;
  shaamConfirmationNumber?: string | null;
  shaamSubmittedAt?: Date | null;
}

type FirestorePatch = Partial<Pick<
  FirestoreTaxSessionRecord,
  | 'status'
  | 'label'
  | 'lockedAt'
  | 'closedAt'
  | 'draftSnapshotId'
  | 'approvedSnapshotId'
  | 'approvedAt'
  | 'shaamConfirmationNumber'
  | 'shaamSubmittedAt'
>>;

function collection(userId: string) {
  return requireFirestore().collection('users').doc(userId).collection('taxSessions');
}

function toDate(value: unknown, fallback = new Date()): Date {
  if (value instanceof Date) return value;
  if (value && typeof value === 'object' && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback;
}

function mapRecord(
  userId: string,
  id: string,
  data: Record<string, unknown>,
): FirestoreTaxSessionRecord {
  const createdAt = toDate(data.createdAt);
  return {
    id,
    userId,
    businessId: typeof data.businessId === 'string' && data.businessId ? data.businessId : userId,
    taxYear: typeof data.taxYear === 'number' ? data.taxYear : createdAt.getUTCFullYear(),
    periodType: typeof data.periodType === 'string' && data.periodType ? data.periodType : 'monthly',
    periodStart: toDate(data.periodStart, createdAt),
    periodEnd: toDate(data.periodEnd, createdAt),
    status: ((typeof data.status === 'string' ? data.status : 'open') as TaxSessionStatus),
    label: typeof data.label === 'string' ? data.label : null,
    createdAt,
    updatedAt: toDate(data.updatedAt, createdAt),
    lockedAt: data.lockedAt ? toDate(data.lockedAt) : null,
    closedAt: data.closedAt ? toDate(data.closedAt) : null,
    draftSnapshotId: typeof data.draftSnapshotId === 'string' ? data.draftSnapshotId : null,
    approvedSnapshotId: typeof data.approvedSnapshotId === 'string' ? data.approvedSnapshotId : null,
    approvedAt: data.approvedAt ? toDate(data.approvedAt) : null,
    shaamConfirmationNumber: typeof data.shaamConfirmationNumber === 'string' ? data.shaamConfirmationNumber : null,
    shaamSubmittedAt: data.shaamSubmittedAt ? toDate(data.shaamSubmittedAt) : null,
  };
}

export async function listFirestoreTaxSessions(userId: string): Promise<FirestoreTaxSessionRecord[]> {
  const snapshot = await collection(userId).orderBy('createdAt', 'desc').get();
  return snapshot.docs.map((doc) => mapRecord(userId, doc.id, doc.data() as Record<string, unknown>));
}

export async function getFirestoreTaxSessionById(
  userId: string,
  taxSessionId: string,
): Promise<FirestoreTaxSessionRecord | null> {
  const snapshot = await collection(userId).doc(taxSessionId).get();
  if (!snapshot.exists) return null;
  return mapRecord(userId, snapshot.id, snapshot.data() as Record<string, unknown>);
}

export async function findOpenFirestoreTaxSession(
  userId: string,
): Promise<FirestoreTaxSessionRecord | null> {
  const snapshot = await collection(userId)
    .where('status', '==', 'open')
    .orderBy('createdAt', 'desc')
    .limit(1)
    .get();
  if (snapshot.empty) return null;
  const doc = snapshot.docs[0];
  return mapRecord(userId, doc.id, doc.data() as Record<string, unknown>);
}

export async function createFirestoreTaxSession(input: {
  userId: string;
  businessId: string;
  taxYear: number;
  periodType: string;
  periodStart: Date;
  periodEnd: Date;
  status: TaxSessionStatus;
  label?: string | null;
}): Promise<FirestoreTaxSessionRecord> {
  const ref = collection(input.userId).doc();
  const now = new Date();
  const payload = {
    id: ref.id,
    userId: input.userId,
    businessId: input.businessId,
    taxYear: input.taxYear,
    periodType: input.periodType,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    status: input.status,
    label: input.label ?? null,
    createdAt: now,
    updatedAt: now,
    lockedAt: null,
    closedAt: null,
    draftSnapshotId: null,
    approvedSnapshotId: null,
    approvedAt: null,
  };
  await ref.set(payload);
  return mapRecord(input.userId, ref.id, payload);
}

export async function updateFirestoreTaxSession(
  userId: string,
  taxSessionId: string,
  patch: FirestorePatch,
  options: { expectedStatus?: TaxSessionStatus } = {},
): Promise<FirestoreTaxSessionRecord | null> {
  const ref = collection(userId).doc(taxSessionId);

  // Status-transition writes run in a transaction with a precondition on the
  // current status, so concurrent approve/reopen/close cannot both win.
  if (options.expectedStatus !== undefined) {
    const expectedStatus = options.expectedStatus;
    return requireFirestore().runTransaction(async (txn) => {
      const snapshot = await txn.get(ref);
      if (!snapshot.exists) return null;
      const data = snapshot.data() as Record<string, unknown>;
      if (data.status !== expectedStatus) {
        throw new SessionStatusConflictError(String(data.status), expectedStatus);
      }
      const payload = { ...patch, updatedAt: new Date() };
      txn.set(ref, payload, { merge: true });
      return mapRecord(userId, snapshot.id, { ...data, ...payload });
    });
  }

  const snapshot = await ref.get();
  if (!snapshot.exists) return null;
  await ref.set({ ...patch, updatedAt: new Date() }, { merge: true });
  const updated = await ref.get();
  return mapRecord(userId, updated.id, updated.data() as Record<string, unknown>);
}
