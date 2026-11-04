import { db } from '@/lib/firebase/shared';
import type { BusinessProfile } from './document-record';

function profileRef(userId: string) {
  const firestore = db();
  if (!firestore) throw new Error('Firestore not initialized');
  return firestore.collection('users').doc(userId).collection('businessProfile').doc('profile');
}

export async function getBusinessProfile(userId: string): Promise<BusinessProfile | null> {
  const snap = await profileRef(userId).get();
  if (!snap.exists) return null;
  const data = snap.data() as Record<string, unknown>;
  return {
    userId,
    businessNameHe: data.businessNameHe ? String(data.businessNameHe) : undefined,
    businessNameEn: data.businessNameEn ? String(data.businessNameEn) : undefined,
    taxId: String(data.taxId ?? ''),
    accountantName: data.accountantName ? String(data.accountantName) : undefined,
    accountantEmail: data.accountantEmail ? String(data.accountantEmail) : undefined,
    defaultReportingMode: (data.defaultReportingMode as BusinessProfile['defaultReportingMode']) ?? 'bimonthly',
  };
}

export async function upsertBusinessProfile(
  userId: string,
  profile: Omit<BusinessProfile, 'userId'>,
): Promise<BusinessProfile> {
  await profileRef(userId).set({ ...profile, userId }, { merge: true });
  return { userId, ...profile };
}
