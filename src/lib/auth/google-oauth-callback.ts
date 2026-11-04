import { NextRequest, NextResponse } from 'next/server';
import {
  getGoogleOAuth2Client,
  getPreferredAppOrigin,
  parseGoogleOAuthState,
  sanitizeGoogleCallbackUrl,
  getRequestOrigin,
} from '@/lib/auth/google-oauth';
import { getAuthGoogleId, getFirebaseLocalDevUserId } from '@/lib/env/server-app-hosting-env';
import { syncUserProfileToFirebase } from '@/lib/firebase/firestore-sync';
import { persistGoogleWorkspaceTokens } from '@/lib/google/workspace';
import { getFirebaseAdminAuth } from '@/lib/firebase/admin';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { resolveCanonicalUserIdForPrisma } from '@/lib/ensure-prisma-user';

function buildLoginRedirect(req: NextRequest, callbackUrl: string, params: Record<string, string>) {
  const publicOrigin = getPreferredAppOrigin(new URL(req.url).origin);
  const loginUrl = new URL('/login', publicOrigin);
  if (callbackUrl !== '/dashboard') {
    loginUrl.searchParams.set('callbackUrl', callbackUrl);
  }
  for (const [key, value] of Object.entries(params)) {
    loginUrl.searchParams.set(key, value);
  }
  return NextResponse.redirect(loginUrl);
}

export async function handleGoogleOAuthCallback(req: NextRequest) {
  const reqUrl = new URL(req.url);
  const oauthState = parseGoogleOAuthState(reqUrl.searchParams.get('state'));
  const callbackUrl = sanitizeGoogleCallbackUrl(oauthState.callbackUrl);
  const code = reqUrl.searchParams.get('code');
  const error = reqUrl.searchParams.get('error');

  if (error) {
    console.error('[Google OAuth Callback] Error:', error);
    return buildLoginRedirect(req, callbackUrl, { error: 'OAuthFailed' });
  }

  if (!code) {
    return buildLoginRedirect(req, callbackUrl, { error: 'NoCode' });
  }

  try {
    const origin = getRequestOrigin(req);
    const oauth2Client = getGoogleOAuth2Client(origin);
    const { tokens } = await oauth2Client.getToken(code);

    const sessionUser = await getSessionUserOrNull(req);
    const isBypassUser = sessionUser?.id === getFirebaseLocalDevUserId();
    const activeSessionUser = isBypassUser ? null : sessionUser;
    
    const auth = getFirebaseAdminAuth();
    if (!auth) {
      return buildLoginRedirect(req, callbackUrl, { error: 'AuthUnavailable' });
    }

    let firebaseAuthUserId = activeSessionUser?.id;
    let canonicalUserId = activeSessionUser?.id;
    let profile: { name?: string | null; email?: string | null; image?: string | null } = {
      name: activeSessionUser?.name ?? null,
      email: activeSessionUser?.email ?? null,
      image: null,
    };

    if (tokens.id_token) {
      const ticket = await oauth2Client.verifyIdToken({
        idToken: tokens.id_token,
        audience: getAuthGoogleId(),
      });
      const payload = ticket.getPayload();
      const email = payload?.email?.trim() || null;
      profile = {
        name: payload?.name || activeSessionUser?.name || null,
        email: email || activeSessionUser?.email || null,
        image: payload?.picture || null,
      };

      if (!firebaseAuthUserId && email) {
        try {
          const existingUser = await auth.getUserByEmail(email);
          firebaseAuthUserId = existingUser.uid;
        } catch {
          const createdUser = await auth.createUser({
            email,
            emailVerified: true,
            displayName: payload?.name || undefined,
            photoURL: payload?.picture || undefined,
          });
          firebaseAuthUserId = createdUser.uid;
        }
      }
    }

    if (!firebaseAuthUserId) {
      return buildLoginRedirect(req, callbackUrl, { error: 'NoUserId' });
    }

    canonicalUserId =
      activeSessionUser?.id ||
      (await resolveCanonicalUserIdForPrisma(firebaseAuthUserId, {
        name: profile.name ?? null,
        email: profile.email ?? null,
      }));

    await syncUserProfileToFirebase({
      id: canonicalUserId,
      name: profile.name ?? null,
      email: profile.email ?? null,
      image: profile.image ?? null,
    });

    await persistGoogleWorkspaceTokens(canonicalUserId, {
      accessToken: tokens.access_token ?? undefined,
      expiresAt: tokens.expiry_date ?? undefined,
      refreshToken: tokens.refresh_token ?? undefined,
      scopes:
        typeof tokens.scope === 'string'
          ? tokens.scope.split(' ').filter(Boolean)
          : undefined,
    });

    if (activeSessionUser?.id) {
      const publicOrigin = getPreferredAppOrigin(new URL(req.url).origin);
      const destination = new URL(callbackUrl, publicOrigin);
      destination.searchParams.set('google', 'connected');
      return NextResponse.redirect(destination);
    }

    const customToken = await auth.createCustomToken(firebaseAuthUserId);
    return buildLoginRedirect(req, callbackUrl, {
      token: customToken,
      google: 'connected',
    });
  } catch (err) {
    console.error('[Google OAuth Callback] Exception:', err);
    return buildLoginRedirect(req, callbackUrl, { error: 'OAuthException' });
  }
}
