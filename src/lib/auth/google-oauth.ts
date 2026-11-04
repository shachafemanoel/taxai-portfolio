import { google } from 'googleapis';
import { NextRequest } from 'next/server';
import { getAuthGoogleId, getAuthGoogleSecret } from '@/lib/env/server-app-hosting-env';

export const GOOGLE_AUTH_CALLBACK_PATH = '/api/auth/google/callback';

type GoogleOAuthState = {
  callbackUrl: string;
};

function normalizeOrigin(origin: string) {
  const normalized = origin.trim().replace(/\/+$/, '');
  try {
    return new URL(normalized).origin;
  } catch {
    return normalized;
  }
}

export function getPreferredAppOrigin(origin: string) {
  if (origin.includes('0.0.0.0')) {
    console.warn('[getPreferredAppOrigin] WARNING: Origin contains 0.0.0.0. This is an invalid redirect URI. Falling back.');
  }
  const configuredOrigin =
    process.env.APPHOSTING_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.AUTH_URL ||
    process.env.NEXTAUTH_URL;

  console.log('[getPreferredAppOrigin] Input origin:', origin);
  console.log('[getPreferredAppOrigin] Configured env vars:', {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    AUTH_URL: process.env.AUTH_URL,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    configuredOrigin,
  });

  // When running locally, prefer the local origin over the configured one
  // so that developers can test OAuth locally without being redirected to production.
  if (process.env.NODE_ENV !== 'production' && (origin.includes('localhost') || origin.includes('127.0.0.1'))) {
    const result = normalizeOrigin(origin);
    console.log('[getPreferredAppOrigin] Local dev detected, returning local origin:', result);
    return result;
  }

  // Always prefer configuredOrigin if available, especially to avoid resolving to internal app hosting ports (e.g. localhost:6000)
  if (configuredOrigin) {
    const result = normalizeOrigin(configuredOrigin);
    console.log('[getPreferredAppOrigin] Using configuredOrigin:', result);
    return result;
  }

  if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
    const result = normalizeOrigin(origin);
    console.log('[getPreferredAppOrigin] Localhost detected, returning:', result);
    return result;
  }

  // Safety check for 0.0.0.0
  if (origin.includes('0.0.0.0')) {
    console.log('[getPreferredAppOrigin] 0.0.0.0 detected, falling back to configured or default localhost:', configuredOrigin || 'http://localhost:3000');
    return normalizeOrigin(configuredOrigin || 'http://localhost:3000');
  }

  const result = normalizeOrigin(origin);
  console.log('[getPreferredAppOrigin] Returning:', result);
  return result;
}

export function getRequestOrigin(req: NextRequest) {
  const forwardedHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const forwardedProto = req.headers.get('x-forwarded-proto') || 'http';

  console.log('[getRequestOrigin] Headers:', {
    'x-forwarded-host': req.headers.get('x-forwarded-host'),
    'host': req.headers.get('host'),
    'x-forwarded-proto': req.headers.get('x-forwarded-proto'),
  });
  console.log('[getRequestOrigin] req.nextUrl.origin:', req.nextUrl.origin);

  if (forwardedHost) {
    if (forwardedHost.includes('0.0.0.0')) {
        console.log('[getRequestOrigin] 0.0.0.0 detected in forwardedHost, ignoring headers');
    } else {
      const result = `${forwardedProto}://${forwardedHost}`;
      console.log('[getRequestOrigin] Resolving via forwarded headers to:', result);
      return result;
    }
  }

  // Safety check for 0.0.0.0 in req.nextUrl.origin
  if (req.nextUrl.origin.includes('0.0.0.0')) {
     const configuredOrigin =
       process.env.NEXT_PUBLIC_APP_URL ||
       process.env.AUTH_URL ||
       process.env.NEXTAUTH_URL;
     if (configuredOrigin) {
       console.log('[getRequestOrigin] 0.0.0.0 detected in nextUrl.origin, returning configuredOrigin:', configuredOrigin);
       return normalizeOrigin(configuredOrigin);
     }
     console.log('[getRequestOrigin] 0.0.0.0 detected in nextUrl.origin, falling back to default http://localhost:3000');
     return 'http://localhost:3000';
  }

  const result = req.nextUrl.origin;
  console.log('[getRequestOrigin] Resolving via req.nextUrl.origin to:', result);
  return result;
}

export function sanitizeGoogleCallbackUrl(callbackUrl: string | null | undefined) {
  const normalized = callbackUrl?.trim();
  if (!normalized || !normalized.startsWith('/') || normalized.startsWith('//')) {
    return '/dashboard';
  }
  return normalized;
}

export function buildGoogleOAuthState(callbackUrl?: string | null) {
  const payload: GoogleOAuthState = {
    callbackUrl: sanitizeGoogleCallbackUrl(callbackUrl),
  };

  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function parseGoogleOAuthState(state: string | null | undefined): GoogleOAuthState {
  if (!state) {
    return { callbackUrl: '/dashboard' };
  }

  try {
    const decoded = Buffer.from(state, 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded) as Partial<GoogleOAuthState>;
    return {
      callbackUrl: sanitizeGoogleCallbackUrl(parsed.callbackUrl),
    };
  } catch {
    return { callbackUrl: '/dashboard' };
  }
}

export function getGoogleOAuth2Client(origin: string) {
  const clientId = getAuthGoogleId();
  const clientSecret = getAuthGoogleSecret();
  const appOrigin = getPreferredAppOrigin(origin);

  // Prefer the configured app origin so OAuth stays stable across local and hosted environments.
  const redirectUri = `${appOrigin}${GOOGLE_AUTH_CALLBACK_PATH}`;

  return new google.auth.OAuth2(
    clientId,
    clientSecret,
    redirectUri
  );
}

export function buildGoogleAuthorizeUrl(origin: string, callbackUrl?: string | null) {
  const oauth2Client = getGoogleOAuth2Client(origin);

  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    include_granted_scopes: true,
    scope: GOOGLE_AUTH_SCOPES,
    prompt: 'consent',
    state: buildGoogleOAuthState(callbackUrl),
  });
}

export const GOOGLE_AUTH_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
];
