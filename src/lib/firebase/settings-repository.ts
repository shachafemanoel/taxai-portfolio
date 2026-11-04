/**
 * User settings CRUD for Firestore.
 */

import { type AnyData, users } from './shared';

export async function getSettingsFirebase(userId: string) {
  const u = users(userId);
  if (!u) return null;
  const snap = await u.collection('meta').doc('settings').get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() };
}

export async function upsertSettingsFirebase(userId: string, data: AnyData) {
  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');
  const ref = u.collection('meta').doc('settings');

  // Firestore does not allow undefined values. Strip them.
  const cleanData = JSON.parse(JSON.stringify(data));

  await ref.set(
    {
      userId,
      ...cleanData,
      updatedAt: new Date(),
    },
    { merge: true }
  );
  const snap = await ref.get();
  return { id: snap.id, ...snap.data() };
}
