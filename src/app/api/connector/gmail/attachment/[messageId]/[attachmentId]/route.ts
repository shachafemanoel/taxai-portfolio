import { fail, ok } from '@/lib/api/respond';
import { requireGoogleAccessToken } from '@/lib/connector/connector-auth';
import { getGmailAttachment } from '@/lib/connector/gmail';
import { getSessionUserOrNull } from '@/lib/server/user-session';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ messageId: string; attachmentId: string }> },
) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) return fail('UNAUTHORIZED', 'Unauthorized', 401);
    const { messageId, attachmentId } = await params;
    const accessToken = await requireGoogleAccessToken(user.id);
    return ok(await getGmailAttachment(accessToken, messageId, attachmentId));
  } catch (error) {
    const status = typeof (error as any)?.status === 'number' ? (error as any).status : 500;
    return fail((error as any)?.code ?? 'gmail_attachment_failed', (error as Error).message, status);
  }
}
