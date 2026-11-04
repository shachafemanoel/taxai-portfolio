import { getPublicAppUrlOrDevDefault } from '@/lib/env/public-firebase-env';
import { getFirebaseAdminFirestore } from './admin';
import { randomBytes, randomUUID } from 'crypto';

export interface ReportShareData {
  token: string;
  userId: string;
  period: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  isActive: boolean;
  snapshotId?: string | null;
  accountantEmail?: string | null;
  accessCount?: number;
}

export type ReportShareTokenStatus = 'active' | 'expired' | 'revoked';

export interface SnapshotReportShareInput {
  snapshotId: string;
  period: string;
  accountantEmail?: string | null;
  ttlDays?: number;
}

export interface SnapshotReportShareResult {
  token: string;
  url: string;
  expires_at: string;
}

function toDate(value: unknown): Date {
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  return new Date(value as string | number | Date);
}

function mapReportShareDoc(doc: FirebaseFirestore.DocumentSnapshot): ReportShareData {
  const data = doc.data() ?? {};
  const createdAt = toDate(data.createdAt);
  const expiresAt = toDate(data.expiresAt);
  const revokedAt = data.revokedAt ? toDate(data.revokedAt) : null;

  return {
    token: doc.id,
    userId: data.userId as string,
    period: data.period as string,
    createdAt,
    expiresAt,
    revokedAt,
    isActive: !revokedAt && expiresAt >= new Date() && data.isActive !== false,
    snapshotId: typeof data.snapshotId === 'string' ? data.snapshotId : null,
    accountantEmail: typeof data.accountantEmail === 'string' ? data.accountantEmail : null,
    accessCount: typeof data.accessCount === 'number' ? data.accessCount : 0,
  };
}

function statusForShare(share: ReportShareData): ReportShareTokenStatus {
  if (share.revokedAt) return 'revoked';
  if (share.expiresAt < new Date()) return 'expired';
  if (share.isActive === false) return 'revoked';
  return 'active';
}

/**
 * Create a shareable token for a report period.
 * Returns the full public URL for the report.
 */
export async function createReportShare(userId: string, period: string): Promise<string> {
  const db = getFirebaseAdminFirestore();
  if (!db) throw new Error('Firebase not available');

  const existing = await db
    .collection('reportShares')
    .where('userId', '==', userId)
    .where('period', '==', period)
    .get();

  for (const doc of existing.docs) {
    await doc.ref.set({ revokedAt: new Date() }, { merge: true });
  }

  const token = randomBytes(28).toString('hex');
  const createdAt = new Date();
  const expiresAt = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);

  await db.collection('reportShares').doc(token).set({
    userId,
    period,
    createdAt,
    expiresAt,
    revokedAt: null,
    isActive: true,
  });

  return `${getPublicAppUrlOrDevDefault()}/report/${token}`;
}

/**
 * Look up a share token and return its metadata.
 * Returns null if the token doesn't exist or has expired.
 */
export async function getReportShare(token: string): Promise<ReportShareData | null> {
  const db = getFirebaseAdminFirestore();
  if (!db) return null;

  const doc = await db.collection('reportShares').doc(token).get();
  if (!doc.exists) return null;

  const share = mapReportShareDoc(doc);
  if (statusForShare(share) !== 'active') return null;
  return share;
}

export async function listReportShares(userId: string, period?: string) {
  const db = getFirebaseAdminFirestore();
  if (!db) return [];

  let query: FirebaseFirestore.Query = db.collection('reportShares').where('userId', '==', userId);
  if (period) {
    query = query.where('period', '==', period);
  }

  const snapshot = await query.get();
  return snapshot.docs
    .map(mapReportShareDoc)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function revokeReportShare(token: string) {
  const db = getFirebaseAdminFirestore();
  if (!db) throw new Error('Firebase not available');

  const ref = db.collection('reportShares').doc(token);
  const doc = await ref.get();
  if (!doc.exists) {
    return false;
  }

  await ref.set({ revokedAt: new Date(), isActive: false }, { merge: true });
  return true;
}

export async function createSnapshotReportShare(
  userId: string,
  input: SnapshotReportShareInput,
): Promise<SnapshotReportShareResult> {
  const db = getFirebaseAdminFirestore();
  if (!db) throw new Error('Firebase not available');

  const token = randomUUID();
  const createdAt = new Date();
  const expiresAt = new Date(Date.now() + (input.ttlDays ?? 30) * 24 * 60 * 60 * 1000);

  await db.collection('reportShares').doc(token).set({
    userId,
    period: input.period,
    snapshotId: input.snapshotId,
    createdAt,
    expiresAt,
    revokedAt: null,
    isActive: true,
    accountantEmail: input.accountantEmail ?? null,
    accessCount: 0,
  });

  return {
    token,
    url: `${getPublicAppUrlOrDevDefault()}/report/${token}`,
    expires_at: expiresAt.toISOString(),
  };
}

export async function getReportShareForTokenPage(
  token: string,
): Promise<{ share: ReportShareData; status: ReportShareTokenStatus } | null> {
  const db = getFirebaseAdminFirestore();
  if (!db) return null;

  const doc = await db.collection('reportShares').doc(token).get();
  if (!doc.exists) return null;

  const share = mapReportShareDoc(doc);
  return { share, status: statusForShare(share) };
}

export async function incrementReportShareAccessCount(token: string): Promise<void> {
  const db = getFirebaseAdminFirestore();
  if (!db) return;

  const FieldValue = (await import('firebase-admin/firestore')).FieldValue;
  await db.collection('reportShares').doc(token).set(
    {
      accessCount: FieldValue.increment(1),
      lastAccessedAt: new Date(),
    },
    { merge: true },
  );
}
