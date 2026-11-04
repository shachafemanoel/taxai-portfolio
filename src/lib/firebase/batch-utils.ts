/**
 * Firestore batch write utilities.
 */

import { db } from './shared';

/**
 * Delete all documents in a collection using batches of 500
 * (Firestore's write-batch limit).
 */
export async function batchDeleteCollection(
  collection: FirebaseFirestore.CollectionReference,
): Promise<number> {
  const firestore = db();
  if (!firestore) return 0;

  const snapshot = await collection.get();
  const batches: FirebaseFirestore.WriteBatch[] = [];
  let currentBatch = firestore.batch();
  let opCount = 0;
  let deletedCount = 0;

  for (const doc of snapshot.docs) {
    currentBatch.delete(doc.ref);
    opCount++;
    deletedCount++;
    if (opCount >= 500) {
      batches.push(currentBatch);
      currentBatch = firestore.batch();
      opCount = 0;
    }
  }

  if (opCount > 0) batches.push(currentBatch);
  for (const b of batches) await b.commit();
  return deletedCount;
}
