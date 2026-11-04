import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rescanGmailMessage } from '@/lib/gmail/import';
import { gmailUnauthorizedJsonResponse, isGmailUnauthorizedError } from '@/lib/gmail/access-token';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { getInvoiceFirebase, getExpenseFirebase } from '@/lib/firebase/app-data';

const BodySchema = z.object({
  recordId: z.string().min(1),
  recordType: z.enum(['invoice', 'expense']),
  gmailMessageId: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!user.accessToken) {
      return user.authError
        ? gmailUnauthorizedJsonResponse()
        : NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const parsed = BodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request body', details: parsed.error.format() }, { status: 400 });
    }

    const { recordId, recordType, gmailMessageId } = parsed.data;

    // Verify the record exists and belongs to this user before rescanning
    const existing =
      recordType === 'invoice'
        ? await getInvoiceFirebase(user.id, recordId)
        : await getExpenseFirebase(user.id, recordId);

    if (!existing) {
      return NextResponse.json({ error: 'Record not found' }, { status: 404 });
    }

    await rescanGmailMessage(
      user.accessToken,
      gmailMessageId,
      user.id,
      recordType,
      recordId,
    );

    // Fetch and return the updated record
    const updated =
      recordType === 'invoice'
        ? await getInvoiceFirebase(user.id, recordId)
        : await getExpenseFirebase(user.id, recordId);

    return NextResponse.json({ success: true, record: updated });
  } catch (error) {
    console.error('[gmail/rescan] Error:', error);
    if (isGmailUnauthorizedError(error)) return gmailUnauthorizedJsonResponse();
    const message = error instanceof Error ? error.message : 'Rescan failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
