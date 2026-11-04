import {
  isAuthEmulatorFallbackAllowed,
  isFirebaseLocalAuthBypassEnabled,
} from '@/lib/env/server-app-hosting-env';
import { getFirebaseAdminAuth } from '@/lib/firebase/admin';
import { FIREBASE_ID_TOKEN_COOKIE } from '@/lib/auth/constants';
import { resolveGoogleAccessForUser } from '@/lib/firebase/auth-tokens';
import { getLocalDevUserId } from '@/lib/runtime-config';
import { cookies } from 'next/headers';

type AppSessionUser = {
  id: string;
  name?: string | null;
  email?: string | null;
  accessToken?: string;
  authError?: string;
};

function readTokenFromCookieHeader(cookieHeader: string | null): string | null {
  if (!cookieHeader) {
    return null;
  }

  const parts = cookieHeader.split(';');
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part.startsWith(`${FIREBASE_ID_TOKEN_COOKIE}=`)) {
      continue;
    }
    const value = part.slice(FIREBASE_ID_TOKEN_COOKIE.length + 1);
    return value ? decodeURIComponent(value) : null;
  }

  return null;
}

async function getFirebaseIdTokenFromRequest(req?: Request): Promise<string | null> {
  if (req) {
    const authHeader = req.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice('Bearer '.length);
    }

    return readTokenFromCookieHeader(req.headers.get('cookie'));
  }

  const cookieStore = await cookies();
  return cookieStore.get(FIREBASE_ID_TOKEN_COOKIE)?.value ?? null;
}

function routeNeedsGoogleAccess(pathname?: string) {
  if (!pathname) return false;
  return pathname.startsWith('/api/') && !pathname.startsWith('/api/auth/');
}

async function resolveAuthenticatedUser(
  idToken: string,
  pathname?: string,
): Promise<AppSessionUser | null> {
  try {
    const auth = getFirebaseAdminAuth();
    if (!auth) {
      return null;
    }

    const decodedToken = await auth.verifyIdToken(idToken);
    let userId = decodedToken.uid;

    try {
      const { resolveCanonicalUserIdForPrisma } = await import('@/lib/ensure-prisma-user');
      userId = await resolveCanonicalUserIdForPrisma(decodedToken.uid, {
        name: decodedToken.name,
        email: decodedToken.email,
      });
    } catch (err) {
      console.error('[getSessionUserOrNull] Firebase resolveCanonicalUserIdForPrisma failed:', err);
    }

    let accessToken: string | undefined;
    let authError: string | undefined;

    if (routeNeedsGoogleAccess(pathname)) {
      const googleAccess = await resolveGoogleAccessForUser(userId);
      accessToken = googleAccess?.accessToken;
      authError = googleAccess?.authError;
    }

    return {
      id: userId,
      name: decodedToken.name || null,
      email: decodedToken.email || null,
      accessToken,
      authError,
    };
  } catch (err: any) {
    if (err.message?.includes('Firebase ID token has no "kid" claim')) {
      // Only a local Auth emulator legitimately produces kid-less tokens.
      // Everywhere else this is a forged/garbage JWT — fail authentication.
      if (isAuthEmulatorFallbackAllowed()) {
        console.warn('[getSessionUserOrNull] Stale emulator token found in request.');
        return { id: 'stale', authError: 'STALE_EMULATOR_TOKEN' } as any;
      }
      console.warn('[getSessionUserOrNull] Rejected token without "kid" claim outside emulator mode.');
      return null;
    }
    if (err.code === 'auth/id-token-expired') {
      console.warn('[getSessionUserOrNull] Firebase ID token expired.');
      return null;
    }
    console.error('[getSessionUserOrNull] Firebase ID token verification failed:', err);
    return null;
  }
}

export async function getSessionUserOrNull(req?: Request): Promise<AppSessionUser | null> {
  // 1. Check for Firebase Local Auth Bypass (Dev only)
  if (isFirebaseLocalAuthBypassEnabled()) {
    const localUserId = getLocalDevUserId();
    if (localUserId) {
      try {
        const { ensurePrismaUser } = await import('@/lib/ensure-prisma-user');
        await ensurePrismaUser(localUserId, {
          name: 'Local Dev User',
          email: 'local@example.com',
        });
      } catch (err) {
        console.error('[getSessionUserOrNull] ensurePrismaUser failed:', err);
      }
      return {
        id: localUserId,
        name: 'Local Dev User',
        email: 'local@example.com',
      };
    }
  }

  // 2. Try Firebase ID token from bearer auth or the session cookie.
  const idToken = await getFirebaseIdTokenFromRequest(req);
  if (!idToken) {
    return null;
  }

  const pathname = req ? new URL(req.url).pathname : undefined;
  return resolveAuthenticatedUser(idToken, pathname);
}

export async function getUserSession(
  req?: Request,
): Promise<{ user: AppSessionUser | null } | null> {
  const user = await getSessionUserOrNull(req);
  if (!user) return null;
  return { user };
}
