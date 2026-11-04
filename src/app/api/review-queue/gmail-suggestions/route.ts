import { NextResponse } from 'next/server';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { getInvoiceFirebase, getExpenseFirebase } from '@/lib/firebase/app-data';
import { gmailUnauthorizedJsonResponse, isGmailUnauthorizedError } from '@/lib/gmail/access-token';
import {
  type CurrentRecordSnapshot,
} from '@/lib/gmail/review-suggestions';
import { findReviewQueueFieldSuggestions } from '@/lib/review-queue/intelligent-suggestions';
import { findLinkedScanJobForRecord } from '@/lib/review-queue/source-resolution';
import {
  createRecordSnapshotFromExpenseRecord,
  createRecordSnapshotFromInvoiceRecord,
  validateReviewRecord,
} from '@/lib/review-queue/validation';

function parseItemId(itemId: string) {
  const [kind, entityId] = itemId.split(':');
  if (!kind || !entityId) return null;
  if (kind !== 'invoice' && kind !== 'expense') return null;
  return { kind: kind as 'invoice' | 'expense', entityId };
}

export async function GET(req: Request) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Proceed even if user.accessToken is missing; resolveGoogleAccessForUser will handle it downstream.
    if (user.authError && user.authError !== 'MissingRefreshToken') {
      return gmailUnauthorizedJsonResponse();
    }

    const { searchParams } = new URL(req.url);
    const itemId = searchParams.get('itemId') || '';
    const parsed = parseItemId(itemId);
    if (!parsed) {
      return NextResponse.json({ eligible: false, reason: 'invalid_item' }, { status: 400 });
    }

    let gmailMessageId: string | null = null;
    let driveFileId: string | null = null;
    let contentRaw = '';
    let senderEmail: string | null = null;
    let title: string | null = null;
    let recordDate: string | null = null;
    let validationFindings = [] as ReturnType<typeof validateReviewRecord>['findings'];
    let current: CurrentRecordSnapshot;

    if (parsed.kind === 'invoice') {
      const inv = await getInvoiceFirebase(user.id, parsed.entityId);
      if (!inv) return NextResponse.json({ eligible: false, reason: 'not_found' }, { status: 404 });
      const r = inv as Record<string, unknown>;
      contentRaw = (r.contentRaw as string) || '';
      gmailMessageId = (r.gmailMessageId as string) || null;
      driveFileId = (r.driveFileId as string) || null;
      senderEmail = (r.senderEmail as string) || null;
      title = (r.senderName as string) || null;
      recordDate = (r.date as string) || null;
      current = {
        invoiceNumber: (r.invoiceNumber as string) || null,
        amount: Number(r.amount || 0),
        vat: Number(r.vat || 0),
        totalAmount: Number(r.totalAmount || 0),
        taxId: (r.senderTaxId as string) || null,
      };
      validationFindings = validateReviewRecord(createRecordSnapshotFromInvoiceRecord(r)).findings;
    } else {
      const exp = await getExpenseFirebase(user.id, parsed.entityId);
      if (!exp) return NextResponse.json({ eligible: false, reason: 'not_found' }, { status: 404 });
      const r = exp as Record<string, unknown>;
      contentRaw = (r.contentRaw as string) || '';
      gmailMessageId = (r.gmailMessageId as string) || null;
      driveFileId = (r.driveFileId as string) || null;
      senderEmail = (r.senderEmail as string) || null;
      title = (r.description as string) || null;
      recordDate = (r.date as string) || null;
      current = {
        invoiceNumber: (r.invoiceNumber as string) || null,
        amount: Number(r.amount || 0),
        vat: Number(r.vat || 0),
        totalAmount: Number(r.totalAmount || 0),
        taxId: (r.supplierTaxId as string) || null,
      };
      validationFindings = validateReviewRecord(createRecordSnapshotFromExpenseRecord(r)).findings;
    }

    if (!gmailMessageId?.trim()) {
      return NextResponse.json({
        eligible: false,
        reason: 'no_gmail_message',
        message: 'רשומה זו לא מקושרת להודעת Gmail — אין קבצים נוספים לסריקה מהמקור.',
      });
    }

    const linkedScanJob = await findLinkedScanJobForRecord(user.id, parsed.kind, parsed.entityId);

    const suggestion = await findReviewQueueFieldSuggestions({
      userId: user.id,
      accessToken: user.accessToken,
      kind: parsed.kind,
      current,
      contentRaw,
      gmailMessageId: gmailMessageId.trim(),
      driveFileId,
      senderEmail,
      title,
      recordDate,
      gmailOnly: true,
      linkedScanJob,
      validationFindings,
    });

    if (suggestion.meta.sourceCount === 0 || suggestion.meta.gmailMessagesScanned.length === 0) {
      return NextResponse.json({
        eligible: false,
        reason: 'no_gmail_evidence',
        message: 'לא נמצאו פרטי Gmail שימושיים להשלמת השדות.',
      });
    }

    return NextResponse.json({
      eligible: true,
      kind: parsed.kind,
      gmailMessageId: gmailMessageId.trim(),
      current,
      suggested: suggestion.suggested,
      fillsGaps: suggestion.fillsGaps,
      meta: {
        attachmentsScanned: suggestion.meta.attachmentsScanned,
        attachmentFileNames: suggestion.meta.attachmentFileNames,
        extractionMethod: suggestion.meta.gmailMessagesScanned.length > 1 ? 'gmail_multi_source' : 'gmail_linked_message',
        mergedTextChars: suggestion.meta.textChars,
        sourceCount: suggestion.meta.sourceCount,
        sourceLabels: suggestion.meta.sourceLabels,
        gmailQueries: suggestion.meta.gmailQueries,
      },
    });
  } catch (error) {
    console.error('GET /api/review-queue/gmail-suggestions error:', error);
    if (isGmailUnauthorizedError(error)) return gmailUnauthorizedJsonResponse();
    return NextResponse.json({ error: 'Failed to load Gmail suggestions' }, { status: 500 });
  }
}
