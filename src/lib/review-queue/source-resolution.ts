import 'server-only';

import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import { extractStoredFileEvidence } from '@/lib/invoice-processing/stored-file-loader';
import type { ReviewItemKind } from '@/lib/review-queue/types';

export async function findLinkedScanJobForRecord(
  userId: string,
  kind: Extract<ReviewItemKind, 'invoice' | 'expense'>,
  entityId: string,
) {
  const scanJobs = new ScanJobRepository();
  return scanJobs.findLatestLinkedRecord(userId, kind, entityId);
}

export function buildReviewProvenance(params: {
  linkedScanJobId?: string | null;
  gmailMessageId?: string | null;
  contentRaw?: string | null;
  driveFileId?: string | null;
}) {
  const provenance: string[] = [];
  if (params.linkedScanJobId) provenance.push('מקושר לסריקת מקור');
  if (params.gmailMessageId) provenance.push('מקושר ל-Gmail');
  if (params.contentRaw?.trim()) provenance.push('OCR שמור');
  if (params.driveFileId?.trim()) provenance.push('קובץ מקור זמין');
  return provenance;
}

export async function collectLinkedScanJobEvidence(params: {
  linkedScanJobId?: string | null;
  userId: string;
  kind: Extract<ReviewItemKind, 'invoice' | 'expense'>;
  entityId: string;
  accessToken?: string;
}) {
  const linkedScanJob =
    params.linkedScanJobId
      ? await new ScanJobRepository().getById(params.userId, params.linkedScanJobId)
      : await findLinkedScanJobForRecord(params.userId, params.kind, params.entityId);

  if (!linkedScanJob) {
    return {
      linkedScanJob: null,
      fileEvidence: null,
    };
  }

  const fileEvidence = await extractStoredFileEvidence({
    scanJob: linkedScanJob,
    accessToken: params.accessToken,
  });

  return {
    linkedScanJob,
    fileEvidence,
  };
}
