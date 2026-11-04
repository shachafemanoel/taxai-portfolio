import { google, type drive_v3, type gmail_v1, type sheets_v4 } from 'googleapis';
import { getFirebaseAdminFirestore, getFirebaseAdminDataConnect } from '@/lib/firebase/admin';
import { getSettingsFirebase, upsertSettingsFirebase } from '@/lib/firebase/app-data';
import { exchangeGoogleRefreshToken } from '@/lib/oidc-token-exchange';
import { connectorConfig } from '@/lib/dataconnect/sdk';
import { getAppDataSource } from '@/lib/env/server-app-hosting-env';

export type GoogleAccessResolution =
  | { accessToken: string; authError?: undefined }
  | { accessToken?: undefined; authError: string }
  | null;

export type PersistGoogleWorkspaceTokensInput = {
  accessToken?: string | null;
  expiresAt?: number | null;
  refreshToken?: string | null;
  scopes?: string[] | null;
};

export type GoogleConnectionMetadata = {
  connected: boolean;
  email?: string;
  scopes?: string[];
  authError?: boolean;
  revoked?: boolean;
  lastCheckedAt?: string;
  ok?: boolean;
  status?: 'ok' | 'error';
};

const MIN_TOKEN_VALIDITY_MS = 5 * 60 * 1000;

function normalizeTokenExpiry(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  const candidate = value as { toMillis?: () => number } | null | undefined;
  if (typeof candidate?.toMillis === 'function') {
    const millis = candidate.toMillis();
    return Number.isFinite(millis) ? millis : null;
  }

  return null;
}

function getSelectedDataConnect() {
  if (getAppDataSource() !== 'dataconnect') {
    return null;
  }
  return getFirebaseAdminDataConnect(connectorConfig as any);
}

function normalizeIsoDate(value: unknown): string | undefined {
  if (!value) {
    return undefined;
  }
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }
  const timestamp = value as { toDate?: () => Date; toMillis?: () => number };
  if (typeof timestamp?.toDate === 'function') {
    const date = timestamp.toDate();
    return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
  }
  if (typeof timestamp?.toMillis === 'function') {
    const date = new Date(timestamp.toMillis());
    return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
  }
  const date = new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

function normalizeScopes(scopes?: string[] | null) {
  if (!Array.isArray(scopes)) {
    return undefined;
  }

  const normalized = Array.from(
    new Set(
      scopes
        .map((scope) => scope?.trim())
        .filter((scope): scope is string => Boolean(scope)),
    ),
  );

  return normalized.length > 0 ? normalized : undefined;
}

export async function persistGoogleWorkspaceTokens(
  userId: string,
  input: PersistGoogleWorkspaceTokensInput,
): Promise<void> {
  const refreshToken = input.refreshToken?.trim();
  const accessToken = input.accessToken?.trim();
  const expiresAt = normalizeTokenExpiry(input.expiresAt);
  const scopes = normalizeScopes(input.scopes);
  const updatedAt = new Date();

  const sharedPatch: Record<string, unknown> = {
    updatedAt,
  };

  if (refreshToken) {
    sharedPatch.googleRefreshToken = refreshToken;
    sharedPatch.gmailRefreshToken = refreshToken;
  }

  if (accessToken) {
    sharedPatch.googleAccessToken = accessToken;
  }

  if (expiresAt) {
    sharedPatch.googleAccessTokenExpiresAt = expiresAt;
  }

  if (scopes) {
    sharedPatch.googleAuthorizedScopes = scopes;
  }

  if (Object.keys(sharedPatch).length > 1 || refreshToken || accessToken || expiresAt || scopes) {
    await upsertSettingsFirebase(userId, sharedPatch);

    const dc = getSelectedDataConnect();
    if (dc) {
      try {
        await dc.executeMutation('UpsertUserSettings', {
          uid: userId,
          googleRefreshToken: refreshToken || null,
          googleAccessToken: accessToken || null,
          googleAuthorizedScopes: scopes || null,
        });
      } catch (err) {
        console.error('[persistGoogleWorkspaceTokens] Data Connect error:', err);
      }
    }
  }

  const db = getFirebaseAdminFirestore();
  if (!db) {
    return;
  }

  await db.collection('users').doc(userId).set(
    {
      ...sharedPatch,
      id: userId,
    },
    { merge: true },
  );
}

async function readStoredGoogleAuthState(userId: string) {
  let dcSettings: Record<string, unknown> | null = null;
  const dc = getSelectedDataConnect();
  if (dc) {
    try {
      const res = await dc.executeQuery('GetUserSettings', { uid: userId });
      if (res.data && (res.data as any).userSettings) {
        dcSettings = (res.data as any).userSettings;
      }
    } catch (err) {
      console.error('[readStoredGoogleAuthState] Data Connect error:', err);
    }
  }

  const db = getFirebaseAdminFirestore();
  if (!db) {
    return { root: null, settings: null, dcSettings };
  }

  const userDocRef = db.collection('users').doc(userId);
  const [userDoc, settings] = await Promise.all([
    userDocRef.get(),
    getSettingsFirebase(userId).catch(() => null),
  ]);

  return {
    root: userDoc.data() as Record<string, unknown> | null,
    settings: settings as Record<string, unknown> | null,
    dcSettings,
  };
}

export async function resolveGoogleAccessForUser(userId: string): Promise<GoogleAccessResolution> {
  try {
    const { root, settings, dcSettings } = await readStoredGoogleAuthState(userId);

    // Check Data Connect first for access token
    if (dcSettings?.googleAccessToken) {
      // NOTE: Data Connect does not store expiry in this schema currently, but we can verify it downstream.
      // If we had expiry we would check it here. Let's just fall through to refresh for now if we can't be sure,
      // or we can just try using it.
    }

    if (root?.googleAccessToken) {
      const expiresAt = normalizeTokenExpiry(root.googleAccessTokenExpiresAt);
      if (expiresAt && expiresAt > Date.now() + MIN_TOKEN_VALIDITY_MS) {
        return { accessToken: String(root.googleAccessToken) };
      }
    }

    const refreshTokenCandidate =
      dcSettings?.googleRefreshToken ??
      root?.googleRefreshToken ??
      root?.gmailRefreshToken ??
      settings?.googleRefreshToken ??
      settings?.gmailRefreshToken;
    const refreshToken =
      typeof refreshTokenCandidate === 'string' ? refreshTokenCandidate.trim() : '';

    if (!refreshToken) {
      return { authError: 'MissingRefreshToken' };
    }

    const refreshed = await exchangeGoogleRefreshToken(refreshToken);
    if (refreshed.ok !== true) {
      return { authError: refreshed.error };
    }

    const scopeCandidate =
      root?.googleAuthorizedScopes ??
      settings?.googleAuthorizedScopes;
    const scopes = Array.isArray(scopeCandidate)
      ? scopeCandidate.map((scope) => String(scope))
      : undefined;

    await persistGoogleWorkspaceTokens(userId, {
      accessToken: refreshed.accessToken,
      expiresAt: refreshed.expiresAt,
      refreshToken: refreshed.refreshToken ?? refreshToken,
      scopes,
    });

    return { accessToken: refreshed.accessToken };
  } catch (err) {
    console.error('[resolveGoogleAccessForUser] Error:', err);
    return { authError: 'InternalError' };
  }
}

export async function getGoogleConnectionMetadata(userId: string): Promise<GoogleConnectionMetadata> {
  try {
    const { root, settings, dcSettings } = await readStoredGoogleAuthState(userId);
    const refreshTokenCandidate =
      dcSettings?.googleRefreshToken ??
      root?.googleRefreshToken ??
      root?.gmailRefreshToken ??
      settings?.googleRefreshToken ??
      settings?.gmailRefreshToken;

    const refreshToken = typeof refreshTokenCandidate === 'string' ? refreshTokenCandidate.trim() : '';
    const emailCandidate = root?.googleEmail ?? settings?.googleEmail ?? root?.gmailEmail ?? settings?.gmailEmail;
    const email = typeof emailCandidate === 'string' ? emailCandidate : undefined;
    const scopeCandidate = dcSettings?.googleAuthorizedScopes ?? root?.googleAuthorizedScopes ?? settings?.googleAuthorizedScopes;

    const updatedAtCandidate = root?.updatedAt ?? settings?.updatedAt;
    const lastCheckedAt = normalizeIsoDate(updatedAtCandidate);

    const base: GoogleConnectionMetadata = {
      connected: !!refreshToken,
      email,
      scopes: Array.isArray(scopeCandidate) ? (scopeCandidate as string[]) : undefined,
      lastCheckedAt,
    };

    if (!refreshToken) {
      return { ...base, ok: false, status: 'error' };
    }

    // Try to resolve access to check for revocation/expiry issues
    const resolution = await resolveGoogleAccessForUser(userId);
    if (resolution?.authError) {
      return {
        ...base,
        connected: true, // we have a token, but it's currently invalid
        authError: true,
        revoked: resolution.authError === 'invalid_grant',
        ok: false,
        status: 'error',
      };
    }

    return { ...base, ok: true, status: 'ok' };
  } catch (err) {
    console.error('[getGoogleConnectionMetadata] Error:', err);
    return { connected: false, ok: false, status: 'error' };
  }
}

export function createGoogleOAuthAccessClient(accessToken: string) {
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: accessToken });
  return auth;
}

export function createGmailClient(accessToken: string): gmail_v1.Gmail {
  return google.gmail({ version: 'v1', auth: createGoogleOAuthAccessClient(accessToken) });
}

export function createDriveClient(accessToken: string): drive_v3.Drive {
  return google.drive({ version: 'v3', auth: createGoogleOAuthAccessClient(accessToken) });
}

export function createSheetsClient(accessToken: string): sheets_v4.Sheets {
  return google.sheets({ version: 'v4', auth: createGoogleOAuthAccessClient(accessToken) });
}

async function getAccessTokenOrThrow(userId: string) {
  const googleAccess = await resolveGoogleAccessForUser(userId);
  if (!googleAccess?.accessToken) {
    throw new Error(googleAccess?.authError || 'Failed to resolve Google access for user');
  }
  return googleAccess.accessToken;
}

export async function getGmailClientForUser(userId: string): Promise<gmail_v1.Gmail> {
  return createGmailClient(await getAccessTokenOrThrow(userId));
}

export async function getDriveClientForUser(userId: string): Promise<drive_v3.Drive> {
  return createDriveClient(await getAccessTokenOrThrow(userId));
}

export async function getSheetsClientForUser(userId: string): Promise<sheets_v4.Sheets> {
  return createSheetsClient(await getAccessTokenOrThrow(userId));
}
