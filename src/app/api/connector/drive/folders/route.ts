import { fail, ok } from '@/lib/api/respond';
import { requireGoogleAccessToken } from '@/lib/connector/connector-auth';
import { listDriveFolders } from '@/lib/connector/drive';
import { getSessionUserOrNull } from '@/lib/server/user-session';

export async function GET(req: Request) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) return fail('UNAUTHORIZED', 'Unauthorized', 401);
    const parentId = new URL(req.url).searchParams.get('parent_id');
    const accessToken = await requireGoogleAccessToken(user.id);
    return ok(await listDriveFolders(accessToken, parentId));
  } catch (error) {
    const status = typeof (error as any)?.status === 'number' ? (error as any).status : 500;
    return fail((error as any)?.code ?? 'drive_folders_failed', (error as Error).message, status);
  }
}
