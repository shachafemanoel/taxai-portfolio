import { Buffer } from 'node:buffer';
import { fail, ok } from '@/lib/api/respond';
import { requireGoogleAccessToken } from '@/lib/connector/connector-auth';
import { uploadDriveFile } from '@/lib/connector/drive';
import { getSessionUserOrNull } from '@/lib/server/user-session';

export async function POST(req: Request) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) return fail('UNAUTHORIZED', 'Unauthorized', 401);
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return fail('validation_error', 'file is required', 400);
    const parentId = form.get('parent_id');
    const accessToken = await requireGoogleAccessToken(user.id);
    return ok(await uploadDriveFile(accessToken, {
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      data: Buffer.from(await file.arrayBuffer()),
      parentId: typeof parentId === 'string' ? parentId : null,
    }));
  } catch (error) {
    const status = typeof (error as any)?.status === 'number' ? (error as any).status : 500;
    return fail((error as any)?.code ?? 'drive_upload_failed', (error as Error).message, status);
  }
}
