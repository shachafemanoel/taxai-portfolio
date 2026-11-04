import { fail, ok } from '@/lib/api/respond';
import { requireGoogleAccessToken } from '@/lib/connector/connector-auth';
import { shareDriveFile } from '@/lib/connector/drive';
import { getSessionUserOrNull } from '@/lib/server/user-session';

export async function POST(req: Request) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) return fail('UNAUTHORIZED', 'Unauthorized', 401);
    const body = await req.json().catch(() => ({}));
    if (typeof body.file_id !== 'string' || typeof body.email !== 'string') {
      return fail('validation_error', 'file_id and email are required', 400);
    }
    const accessToken = await requireGoogleAccessToken(user.id);
    return ok(await shareDriveFile(accessToken, body.file_id, body.email, body.role));
  } catch (error) {
    const status = typeof (error as any)?.status === 'number' ? (error as any).status : 500;
    return fail((error as any)?.code ?? 'drive_share_failed', (error as Error).message, status);
  }
}
