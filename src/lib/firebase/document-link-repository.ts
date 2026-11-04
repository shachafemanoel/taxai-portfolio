/**
 * DocumentLink CRUD for Firestore.
 *
 * Links connect related records (e.g. a receipt expense to a bank transaction).
 */

import { type AnyData, db } from './shared';

export async function createDocumentLinkFirebase(
  userId: string,
  link: { fromId: string; toId: string; linkType: string; confidence: number; reason?: string },
): Promise<string> {
  const firestore = db();
  if (!firestore) throw new Error('Firestore not initialized');
  const col = firestore.collection('users').doc(userId).collection('documentLinks');
  const existing = await col
    .where('fromId', '==', link.fromId)
    .where('toId', '==', link.toId)
    .where('linkType', '==', link.linkType)
    .limit(1)
    .get();
  if (!existing.empty) return existing.docs[0].id;
  const ref = await col.add({
    ...link,
    userId,
    createdAt: new Date(),
  });
  return ref.id;
}

export async function listDocumentLinksFirebase(
  userId: string,
  recordId: string,
): Promise<Array<AnyData & { id: string }>> {
  const firestore = db();
  if (!firestore) return [];
  const col = firestore.collection('users').doc(userId).collection('documentLinks');
  const [fromSnap, toSnap] = await Promise.all([
    col.where('fromId', '==', recordId).get(),
    col.where('toId', '==', recordId).get(),
  ]);
  const seen = new Set<string>();
  const results: Array<AnyData & { id: string }> = [];
  for (const doc of [...fromSnap.docs, ...toSnap.docs]) {
    if (seen.has(doc.id)) continue;
    seen.add(doc.id);
    results.push({ id: doc.id, ...doc.data() });
  }
  return results;
}

export async function deleteDocumentLinkFirebase(userId: string, linkId: string): Promise<void> {
  const firestore = db();
  if (!firestore) return;
  await firestore.collection('users').doc(userId).collection('documentLinks').doc(linkId).delete();
}
