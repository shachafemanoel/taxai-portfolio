import { timingSafeEqual } from 'node:crypto';

/**
 * Authorization guard for /api/cron/* routes.
 *
 * The ONLY accepted credential is `Authorization: Bearer <CRON_SECRET>`.
 * Platform-style headers (e.g. x-vercel-cron) are NOT trusted: this app runs
 * on Firebase App Hosting, which neither sets nor strips them, so any caller
 * could spoof one. Fail closed: no configured secret means no access.
 */
export function isAuthorizedCronRequest(
  request: Pick<Request, 'headers'>,
  cronSecret: string | null | undefined,
): boolean {
  if (!cronSecret) return false;
  const authHeader = request.headers.get('authorization');
  if (!authHeader) return false;
  const expected = Buffer.from(`Bearer ${cronSecret}`);
  const provided = Buffer.from(authHeader);
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(expected, provided);
}
