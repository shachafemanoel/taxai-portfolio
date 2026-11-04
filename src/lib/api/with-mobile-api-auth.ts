import { errorResponse } from '@/lib/middleware/mobile-response';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { getFirebaseAdminAppCheck } from '@/lib/firebase/admin';
import {
  getMobileRequestId,
  hashUserId,
  logMobileApiEvent,
  VEGA_REQUEST_ID_HEADER,
} from '@/lib/mobile/mobile-api-logger';

export type AuthedUser = {
  id: string;
  name?: string | null;
  email?: string | null;
  accessToken?: string;
  authError?: string;
};

type RouteContext = { params: Promise<Record<string, string | string[]>> };
type MobileAuthedHandler<C extends RouteContext = RouteContext> = (
  req: Request,
  user: AuthedUser,
  ctx?: C,
) => Promise<Response>;

/**
 * Mobile API auth wrapper that preserves the `{ success, error }` contract.
 */
export function withMobileApiAuth<C extends RouteContext = RouteContext>(
  handler: MobileAuthedHandler<C>,
) {
  return async (req: Request, ctx: C): Promise<Response> => {
    const requestId = getMobileRequestId(req);
    const startedAt = Date.now();
    const user = await getSessionUserOrNull(req);
    if (!user?.id) {
      const response = errorResponse('UNAUTHORIZED', 'Missing or invalid Firebase bearer token', undefined, 401);
      response.headers.set(VEGA_REQUEST_ID_HEADER, requestId);
      logMobileApiEvent('warn', 'auth_failed', {
        requestId,
        method: req.method,
        path: new URL(req.url).pathname,
        status: 401,
        durationMs: Date.now() - startedAt,
      });
      return response;
    }
    const appCheckToken = req.headers.get('x-firebase-appcheck');
    const appCheckRequired = process.env.MOBILE_APP_CHECK_ENFORCED === 'true';
    if (appCheckRequired || appCheckToken) {
      const appCheck = getFirebaseAdminAppCheck();
      try {
        if (!appCheck || !appCheckToken) throw new Error('Missing App Check token');
        await appCheck.verifyToken(appCheckToken);
      } catch {
        const response = errorResponse('INVALID_APP_CHECK', 'Missing or invalid Firebase App Check token', undefined, 401);
        response.headers.set(VEGA_REQUEST_ID_HEADER, requestId);
        return response;
      }
    }
    try {
      const response = await handler(req, user, ctx);
      response.headers.set(VEGA_REQUEST_ID_HEADER, requestId);
      logMobileApiEvent(response.status >= 400 ? 'warn' : 'info', 'request_complete', {
        requestId,
        method: req.method,
        path: new URL(req.url).pathname,
        status: response.status,
        durationMs: Date.now() - startedAt,
        user: hashUserId(user.id),
      });
      return response;
    } catch (error) {
      logMobileApiEvent('error', 'request_failed', {
        requestId,
        method: req.method,
        path: new URL(req.url).pathname,
        durationMs: Date.now() - startedAt,
        user: hashUserId(user.id),
        error: error instanceof Error ? error.message : String(error),
      });
      const response = errorResponse('INTERNAL_ERROR', 'An unexpected server error occurred', undefined, 500);
      response.headers.set(VEGA_REQUEST_ID_HEADER, requestId);
      return response;
    }
  };
}
