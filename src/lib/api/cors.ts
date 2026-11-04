/**
 * CORS origin policy for /api/*.
 *
 * Default-deny: with no configured allowlist, no CORS headers are emitted at
 * all — cross-origin browser calls are blocked, while same-origin pages and
 * native clients (URLSession does not enforce CORS) are unaffected.
 *
 * A `*` entry opts into public read access but NEVER together with
 * credentials (the combination lets any website ride a logged-in cookie
 * session). Credentials are only allowed for exact allowlisted origins.
 */
export type CorsDecision = { origin: string; credentials: boolean } | null;

export function resolveCorsOrigin(
  requestOrigin: string | null,
  allowlist: readonly string[],
): CorsDecision {
  const origins = allowlist.map((value) => value.trim()).filter(Boolean);
  if (origins.length === 0) return null;
  if (origins.includes('*')) return { origin: '*', credentials: false };
  if (requestOrigin && origins.includes(requestOrigin)) {
    return { origin: requestOrigin, credentials: true };
  }
  return null;
}

export function parseCorsAllowlist(raw: string | null | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}
