import { fail, ok } from '@/lib/api/respond';
import { requireGoogleAccessToken } from '@/lib/connector/connector-auth';
import { searchGmail } from '@/lib/connector/gmail';
import { getSessionUserOrNull } from '@/lib/server/user-session';

export async function GET(req: Request) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) return fail('UNAUTHORIZED', 'Unauthorized', 401);
    const url = new URL(req.url);
    const query = url.searchParams.get('q') ?? '';
    const maxResults = Math.min(Number(url.searchParams.get('max_results') ?? '25') || 25, 100);
    const accessToken = await requireGoogleAccessToken(user.id);
    return ok(await searchGmail(accessToken, query, maxResults));
  } catch (error) {
    const status = typeof (error as any)?.status === 'number' ? (error as any).status : 500;
    return fail((error as any)?.code ?? 'gmail_search_failed', (error as Error).message, status);
  }
}
