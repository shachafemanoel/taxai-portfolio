import { NextRequest } from 'next/server';
import { getFirebaseAdminAuth } from '@/lib/firebase/admin';
import { syncUserProfileToFirebase } from '@/lib/firebase/firestore-sync';
import { persistGoogleWorkspaceTokens } from '@/lib/google/workspace';
import { resolveCanonicalUserIdForPrisma } from '@/lib/ensure-prisma-user';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return errorResponse('UNAUTHORIZED', 'Authorization header required', undefined, 401);
    }

    const auth = getFirebaseAdminAuth();
    if (!auth) {
      return errorResponse('CONFIGURATION_ERROR', 'Auth not configured', undefined, 500);
    }

    const idToken = authHeader.slice('Bearer '.length);
    const decodedToken = await auth.verifyIdToken(idToken);

    const body = await req.json().catch(() => ({}));
    const { gmailRefreshToken } = body;

    const canonicalUserId = await resolveCanonicalUserIdForPrisma(decodedToken.uid, {
      name: decodedToken.name ?? null,
      email: decodedToken.email ?? null,
    });

    await syncUserProfileToFirebase({
      id: canonicalUserId,
      name: decodedToken.name ?? null,
      email: decodedToken.email ?? null,
      image: decodedToken.picture ?? null,
    });

    if (gmailRefreshToken) {
      await persistGoogleWorkspaceTokens(canonicalUserId, { refreshToken: gmailRefreshToken });
    }

    return successResponse({
      ok: true,
      userId: canonicalUserId,
      syncedAt: new Date().toISOString(),
      hasRefreshToken: Boolean(gmailRefreshToken),
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';

    if (msg.includes('Firebase ID token has no "kid" claim')) {
      return errorResponse('STALE_EMULATOR_TOKEN', 'Stale emulator token. Please logout and login again.', undefined, 401);
    }

    console.error('[auth/sync] error:', msg);
    return errorResponse('AUTH_ERROR', msg || 'Auth sync failed', undefined, 500);
  }
}
