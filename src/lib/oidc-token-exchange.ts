import { getAuthGoogleId, getAuthGoogleSecret } from '@/lib/env/server-app-hosting-env';

export type GoogleTokenRefreshResult =
  | { ok: true; accessToken: string; expiresAt: number; refreshToken?: string }
  | { ok: false; error: string; raw?: unknown };

export async function exchangeGoogleRefreshToken(
  refreshToken: string,
): Promise<GoogleTokenRefreshResult> {
  const clientId = getAuthGoogleId() ?? '';
  const clientSecret = getAuthGoogleSecret() ?? '';

  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8_000);

  let res: Response;
  try {
    res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: controller.signal,
    });
  } catch (networkErr) {
    const isTimeout = networkErr instanceof Error && networkErr.name === 'AbortError';
    console.error('Google OAuth token refresh network error:', networkErr);
    return { ok: false, error: isTimeout ? 'TokenRefreshTimeout' : 'TokenRefreshNetworkError' };
  } finally {
    clearTimeout(timeoutId);
  }

  const data = (await res.json()) as Record<string, unknown>;

  if (!res.ok) {
    console.error('Google OAuth token refresh failed:', data);
    return { ok: false, error: 'RefreshAccessTokenError', raw: data };
  }

  const accessToken = typeof data.access_token === 'string' ? data.access_token : '';
  const expiresIn = typeof data.expires_in === 'number' ? data.expires_in : 3600;
  if (!accessToken) {
    return { ok: false, error: 'RefreshAccessTokenError', raw: data };
  }

  return {
    ok: true,
    accessToken,
    expiresAt: Date.now() + expiresIn * 1000,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
  };
}
