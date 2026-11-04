import { toCanonicalScanJobStatus } from '@/lib/documents/document-status';

export function isActiveSessionScanJob(data: Record<string, unknown>) {
  if (data.status === 'NOT_TAX_RELEVANT') return false;

  const status = toCanonicalScanJobStatus(data.status as string | null | undefined);
  return !data.deletedAt &&
    data.isDeleted !== true &&
    data.notTaxRelevant !== true &&
    status !== 'rejected';
}

export function isActiveAccountingRecord(data: Record<string, unknown>) {
  return !data.deletedAt &&
    data.isDeleted !== true &&
    data.notTaxRelevant !== true &&
    data.status !== 'NOT_TAX_RELEVANT';
}
