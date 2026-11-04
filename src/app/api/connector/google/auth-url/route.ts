import { getSessionUserOrNull } from '@/lib/server/user-session';
import { fail, ok } from '@/lib/api/respond';
import { buildConnectorAuthUrl } from '@/lib/connector/connector-auth';

export async function GET(req: Request) {
  const user = await getSessionUserOrNull(req);
  if (!user) return fail('UNAUTHORIZED', 'Unauthorized', 401);
  return ok({ auth_url: buildConnectorAuthUrl(req) });
}
