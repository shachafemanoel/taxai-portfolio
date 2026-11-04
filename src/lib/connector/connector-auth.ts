import { buildGoogleAuthorizeUrl, sanitizeGoogleCallbackUrl } from '@/lib/auth/google-oauth';
import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import { upsertSettingsFirebase } from '@/lib/firebase/app-data';
import { getGoogleConnectionMetadata, resolveGoogleAccessForUser } from '@/lib/google/workspace';

export async function getConnectorStatus(userId: string) {
  return getGoogleConnectionMetadata(userId);
}

export function buildConnectorAuthUrl(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const callbackUrl = sanitizeGoogleCallbackUrl(url.searchParams.get('callback_url'));
  return buildGoogleAuthorizeUrl(origin, callbackUrl);
}

export async function requireGoogleAccessToken(userId: string) {
  const access = await resolveGoogleAccessForUser(userId);
  if (!access?.accessToken) {
    const message = access?.authError ?? 'Google connector is not connected';
    throw Object.assign(new Error(message), { code: 'google_not_connected', status: 401 });
  }
  return access.accessToken;
}

export async function disconnectGoogleConnector(userId: string) {
  await upsertSettingsFirebase(userId, {
    googleAccessToken: null,
    googleAccessTokenExpiresAt: null,
    googleRefreshToken: null,
    gmailRefreshToken: null,
    googleAuthorizedScopes: null,
    updatedAt: new Date(),
  });

  const db = getFirebaseAdminFirestore();
  if (db) {
    await db.collection('users').doc(userId).set(
      {
        googleAccessToken: null,
        googleAccessTokenExpiresAt: null,
        googleRefreshToken: null,
        gmailRefreshToken: null,
        googleAuthorizedScopes: null,
        updatedAt: new Date(),
      },
      { merge: true },
    );
  }

  return { disconnected: true };
}
