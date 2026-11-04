import { getFirebaseLocalDevUserId } from '@/lib/env/server-app-hosting-env';

/** Firestore is the only data store. */
export function isFirebaseDataSource() {
  return true;
}

export function getLocalDevUserId() {
  return getFirebaseLocalDevUserId();
}
