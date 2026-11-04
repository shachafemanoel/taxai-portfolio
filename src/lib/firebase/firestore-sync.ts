// import 'server-only';

import type { Firestore } from 'firebase-admin/firestore';
import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';

function usersCollection(db: Firestore) {
  return db.collection('users');
}

async function runFirestoreSync(label: string, operation: (db: Firestore) => Promise<void>) {
  const db = getFirebaseAdminFirestore();

  if (!db) {
    return false;
  }

  try {
    await operation(db);
    return true;
  } catch (error) {
    console.error(`${label} Firestore sync failed:`, error);
    return false;
  }
}

export async function syncUserProfileToFirebase(user: {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}) {
  return runFirestoreSync('User profile', async (db) => {
    await usersCollection(db)
      .doc(user.id)
      .set(
        {
          id: user.id,
          name: user.name ?? null,
          email: user.email ?? null,
          image: user.image ?? null,
          source: 'app',
          updatedAt: new Date(),
        },
        { merge: true },
      );
  });
}
