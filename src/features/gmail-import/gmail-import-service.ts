import crypto from 'node:crypto';
import { db } from '@/lib/firebase/shared';
import { getGmailClient } from '@/lib/gmail/client';
import { scanGmailMessages } from '@/lib/gmail/import';
import { getAttachment, parseInvoicePdf } from '@/lib/gmail/parser';
import { preprocessDocumentForAnalysis } from '@/lib/ai/document-preprocess';
import { isScannableInvoiceAttachmentMime } from '@/lib/gmail/attachment-mimes';
import { getBusinessProfile } from '@/lib/documents/business-profile-repository';
import { createDocument, findByHash } from '@/lib/documents/document-repository';
import { classifyDocument } from '@/features/documents/classification-service';
import { extractDocumentFields } from '@/features/documents/extraction-service';
import { checkDuplicate } from '@/features/documents/duplicate-service';
import { shouldNeedsReview, periodFromDate } from '@/lib/documents/document-record';
import type { ImportJob } from '@/lib/documents/document-record';

// ── ImportJob Firestore helpers ───────────────────────────────────────────────

function importJobRef(userId: string, jobId: string) {
  const firestore = db();
  if (!firestore) throw new Error('Firestore not initialized');
  return firestore.collection('users').doc(userId).collection('importJobs').doc(jobId);
}

function importJobCollection(userId: string) {
  const firestore = db();
  if (!firestore) throw new Error('Firestore not initialized');
  return firestore.collection('users').doc(userId).collection('importJobs');
}

function toISO(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof (val as any)?.toDate === 'function') return (val as any).toDate().toISOString();
  return String(val);
}

export async function getImportJob(userId: string, jobId: string): Promise<ImportJob | null> {
  const snap = await importJobRef(userId, jobId).get();
  if (!snap.exists) return null;
  const d = snap.data() as Record<string, unknown>;
  return {
    id: snap.id,
    userId,
    status: (d.status as ImportJob['status']) ?? 'pending',
    fromDate: String(d.fromDate ?? ''),
    toDate: String(d.toDate ?? ''),
    emailsFound: Number(d.emailsFound ?? 0),
    attachmentsDownloaded: Number(d.attachmentsDownloaded ?? 0),
    documentsParsed: Number(d.documentsParsed ?? 0),
    needsReview: Number(d.needsReview ?? 0),
    duplicates: Number(d.duplicates ?? 0),
    error: d.error ? String(d.error) : undefined,
    createdAt: toISO(d.createdAt),
    updatedAt: toISO(d.updatedAt),
  };
}

async function createImportJob(
  userId: string,
  fromDate: string,
  toDate: string,
): Promise<ImportJob> {
  const ref = importJobCollection(userId).doc();
  const now = new Date().toISOString();
  const job: Omit<ImportJob, 'id'> = {
    userId,
    status: 'pending',
    fromDate,
    toDate,
    emailsFound: 0,
    attachmentsDownloaded: 0,
    documentsParsed: 0,
    needsReview: 0,
    duplicates: 0,
    createdAt: now,
    updatedAt: now,
  };
  await ref.set(job);
  return { id: ref.id, ...job };
}

async function patchJob(userId: string, jobId: string, patch: Partial<ImportJob>): Promise<void> {
  await importJobRef(userId, jobId).update({ ...patch, updatedAt: new Date().toISOString() });
}

// ── Import orchestration ──────────────────────────────────────────────────────

export interface StartImportOptions {
  searchMode?: 'all' | 'invoices' | 'known_senders';
}

/**
 * Create an ImportJob and kick off the background import.
 * The import runs in the same async context — for large mailboxes this may be slow.
 * Callers should use `after()` to defer it if the route has a timeout concern.
 */
export async function startGmailImport(
  userId: string,
  accessToken: string,
  fromDate: string,
  toDate: string,
  options: StartImportOptions = {},
): Promise<ImportJob> {
  const job = await createImportJob(userId, fromDate, toDate);
  await patchJob(userId, job.id, { status: 'running' });

  // Run import without awaiting so the API can return the job immediately.
  // The actual processing is deferred via the caller using next/server `after()`.
  runImport(userId, accessToken, job.id, fromDate, toDate, options).catch(() => {
    // Error is recorded inside runImport; swallow here to avoid unhandled rejection
  });

  return { ...job, status: 'running' };
}

async function runImport(
  userId: string,
  accessToken: string,
  jobId: string,
  fromDate: string,
  toDate: string,
  options: StartImportOptions,
): Promise<void> {
  try {
    const gmail = getGmailClient(accessToken);
    const businessProfile = await getBusinessProfile(userId);

    const from = new Date(fromDate);
    const to = new Date(toDate);

    const scanResult = await scanGmailMessages(gmail as any, userId, from, to);
    const messages = scanResult.messages ?? [];

    await patchJob(userId, jobId, { emailsFound: messages.length });

    let attachmentsDownloaded = 0;
    let documentsParsed = 0;
    let needsReview = 0;
    let duplicates = 0;

    for (const msg of messages) {
      if (!msg.attachments || msg.attachments.length === 0) continue;

      for (const att of msg.attachments) {
        if (!isScannableInvoiceAttachmentMime(att.mimeType)) continue;

        try {
          // We need the full message to get attachment IDs
          // The attachment id is not in ScannedMessage; re-fetch from Gmail
          const { getMessageDetails } = await import('@/lib/gmail/client');
          const fullMsg = await getMessageDetails(gmail as any, msg.messageId);
          const parts: any[] = fullMsg.payload?.parts ?? [];
          const attPart = parts.find(
            (p: any) => p.filename === att.filename && p.body?.attachmentId,
          );
          if (!attPart?.body?.attachmentId) continue;

          const buffer = await getAttachment(gmail, msg.messageId, attPart.body.attachmentId);
          attachmentsDownloaded++;

          const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');

          // Check hash duplicate before processing
          const existingByHash = await findByHash(userId, fileHash);
          if (existingByHash) {
            duplicates++;
            await patchJob(userId, jobId, { attachmentsDownloaded, duplicates });
            continue;
          }

          // Extract PDF text
          let pdfText = '';
          let pdfDataUrl: string | undefined;
          if (att.mimeType === 'application/pdf') {
            pdfText = await parseInvoicePdf(buffer);
            pdfDataUrl = `data:application/pdf;base64,${buffer.toString('base64')}`;
          } else {
            const preprocessed = await preprocessDocumentForAnalysis({
              buffer,
              mimeType: att.mimeType,
              filename: att.filename,
            });
            pdfText = preprocessed.rawText;
          }

          // Extract fields
          const fields = await extractDocumentFields({
            pdfText,
            pdfDataUrl,
            fileName: att.filename,
            emailSubject: msg.subject,
            senderContext: `${msg.senderName} <${msg.senderEmail}>`,
            userName: businessProfile?.businessNameHe ?? businessProfile?.businessNameEn,
          });

          // Classify
          const classification = await classifyDocument({
            pdfText,
            businessProfile,
            emailMetadata: { senderEmail: msg.senderEmail, senderName: msg.senderName },
            extractedFields: {
              issuerName: fields.issuerName,
              issuerTaxId: fields.issuerTaxId,
              receiverName: fields.receiverName,
              receiverTaxId: fields.receiverTaxId,
              isIncome: fields.isIncome,
            },
            userId,
          });

          // Duplicate check
          const dupCheck = await checkDuplicate({
            userId,
            fileHash,
            emailMessageId: msg.messageId,
            fileName: att.filename,
            issuerTaxId: fields.issuerTaxId,
            documentNumber: fields.documentNumber,
            relatedDocumentNumber: fields.relatedDocumentNumber,
            issuedAt: fields.issuedAt,
            total: fields.total,
          });

          const period = fields.issuedAt
            ? periodFromDate(fields.issuedAt)
            : periodFromDate(new Date(msg.date));

          const docData = {
            userId,
            source: 'gmail' as const,
            documentType: classification.documentType,
            status: (() => {
              if (dupCheck.status === 'duplicate') return 'duplicate' as const;
              const partial = {
                documentType: classification.documentType,
                documentNumber: fields.documentNumber,
                issuedAt: fields.issuedAt,
                total: fields.total,
                issuerName: fields.issuerName,
                receiverName: fields.receiverName,
                confidence: Math.min(classification.confidence, fields.confidence),
                vatAmount: fields.vatAmount,
                subtotal: fields.subtotal,
                duplicateStatus: dupCheck.status,
              };
              return shouldNeedsReview(partial) ? 'needs_review' as const : 'parsed' as const;
            })(),
            period,
            emailMessageId: msg.messageId,
            senderEmail: msg.senderEmail,
            receivedAt: new Date(msg.date).toISOString(),
            fileName: att.filename,
            filePath: '',
            fileHash,
            duplicateStatus: dupCheck.status,
            matchedDocumentId: dupCheck.matchedId,
            ...fields,
            confidence: Math.min(classification.confidence, fields.confidence),
            extractionSource: fields.extractionSource,
          };

          await createDocument(userId, docData);
          documentsParsed++;

          if (dupCheck.status === 'duplicate') duplicates++;
          else if (docData.status === 'needs_review') needsReview++;

          await patchJob(userId, jobId, {
            attachmentsDownloaded,
            documentsParsed,
            needsReview,
            duplicates,
          });
        } catch {
          // Log and continue processing other attachments
        }
      }
    }

    await patchJob(userId, jobId, {
      status: 'completed',
      attachmentsDownloaded,
      documentsParsed,
      needsReview,
      duplicates,
    });
  } catch (err) {
    await patchJob(userId, jobId, {
      status: 'failed',
      error: err instanceof Error ? err.message : 'Import failed',
    }).catch(() => {});
  }
}
