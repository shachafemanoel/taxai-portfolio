import { getSessionUserOrNull } from '@/lib/server/user-session';
import { fail, ok } from '@/lib/api/respond';
import { disconnectGoogleConnector } from '@/lib/connector/connector-auth';

export async function POST(req: Request) {
  const user = await getSessionUserOrNull(req);
  if (!user) return fail('UNAUTHORIZED', 'Unauthorized', 401);
  return ok(await disconnectGoogleConnector(user.id));
}
