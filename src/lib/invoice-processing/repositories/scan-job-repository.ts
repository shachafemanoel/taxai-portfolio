import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import { toCanonicalScanJobStatus } from '@/lib/documents/document-status';
import { notifyScanJobStatus } from '@/lib/notifications/apns';
import type {
  FinalRecordKind,
  NormalizedInvoice,
  PipelineMetadata,
  RawProcessingResult,
  ScanJobRecord,
  ScanJobSource,
  ScanJobStatus,
  StorageProvider,
  UploadUiKind,
  ValidationResult,
} from '@/lib/invoice-processing/types';

type ScanJobPatch = Partial<{
  source: ScanJobSource;
  sourceRef: string | null;
  status: ScanJobStatus;
  requestedKind: UploadUiKind | null;
  resolvedKind: FinalRecordKind | null;
  originalFileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  fileChecksum: string | null;
  storageProvider: StorageProvider | null;
  storageRef: string | null;
  sourceFileUrl: string | null;
  providerUsed: Record<string, unknown> | null;
  rawText: string | null;
  rawProcessingResult: RawProcessingResult | null;
  normalizedInvoice: NormalizedInvoice | null;
  validationResult: ValidationResult | null;
  linkedRecordType: FinalRecordKind | null;
  linkedRecordId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  pipelineMeta: PipelineMetadata | null;
  summary: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  taxSessionId: string | null;
}>;

function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (value && typeof value === 'object' && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  return new Date(String(value));
}

function parseMaybeJson<T>(value: unknown): T | null {
  if (!value || typeof value !== 'object') return null;
  return value as T;
}

function mapRecord(userId: string, id: string, data: Record<string, unknown>): ScanJobRecord {
  const status = toCanonicalScanJobStatus(data.status as string | null | undefined) as ScanJobStatus;
  return {
    id,
    userId,
    source: (data.source as ScanJobSource) || 'upload',
    sourceRef: typeof data.sourceRef === 'string' ? data.sourceRef : null,
    status,
    requestedKind: (data.requestedKind as UploadUiKind) || null,
    resolvedKind: (data.resolvedKind as FinalRecordKind) || null,
    originalFileName: typeof data.originalFileName === 'string' ? data.originalFileName : null,
    mimeType: typeof data.mimeType === 'string' ? data.mimeType : null,
    fileSize: typeof data.fileSize === 'number' ? data.fileSize : null,
    fileChecksum: typeof data.fileChecksum === 'string' ? data.fileChecksum : null,
    storageProvider: (data.storageProvider as StorageProvider) || null,
    storageRef: typeof data.storageRef === 'string' ? data.storageRef : null,
    sourceFileUrl: typeof data.sourceFileUrl === 'string' ? data.sourceFileUrl : null,
    providerUsed: parseMaybeJson<Record<string, unknown>>(data.providerUsed),
    rawText: typeof data.rawText === 'string' ? data.rawText : null,
    rawProcessingResult: parseMaybeJson<RawProcessingResult>(data.rawProcessingResult),
    normalizedInvoice: parseMaybeJson<NormalizedInvoice>(data.normalizedInvoice),
    validationResult: parseMaybeJson<ValidationResult>(data.validationResult),
    linkedRecordType: (data.linkedRecordType as FinalRecordKind) || null,
    linkedRecordId: typeof data.linkedRecordId === 'string' ? data.linkedRecordId : null,
    errorCode: typeof data.errorCode === 'string' ? data.errorCode : null,
    errorMessage: typeof data.errorMessage === 'string' ? data.errorMessage : null,
    pipelineMeta: parseMaybeJson<PipelineMetadata>(data.pipelineMeta),
    summary: typeof data.summary === 'string' ? data.summary : null,
    startedAt: data.startedAt ? toDate(data.startedAt) : null,
    completedAt: data.completedAt ? toDate(data.completedAt) : null,
    taxSessionId: typeof data.taxSessionId === 'string' ? data.taxSessionId : null,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

function scanJobsCollection(userId: string) {
  return getFirebaseAdminFirestore()?.collection('users').doc(userId).collection('scanJobs') || null;
}

const ACTIVE_REUSE_STATUSES = new Set<ScanJobStatus>([
  'uploaded',
  'queued',
  'processing',
  'needs_review',
  'transient_failure',
]);

const PUSHABLE_SCAN_STATUSES = new Set<ScanJobStatus>([
  'approved',
  'persisted',
  'needs_review',
  'rejected',
  'failed',
  'transient_failure',
]);

export class ScanJobRepository {
  async create(userId: string, data: ScanJobPatch): Promise<ScanJobRecord> {
    const collection = scanJobsCollection(userId);
    if (!collection) {
      throw new Error('Firebase Firestore is not configured');
    }

    const ref = collection.doc();
    const createdAt = new Date();
    const payload = {
      id: ref.id,
      userId,
      source: data.source || 'upload',
      sourceRef: data.sourceRef ?? null,
      status: toCanonicalScanJobStatus(data.status),
      requestedKind: data.requestedKind ?? null,
      resolvedKind: data.resolvedKind ?? null,
      originalFileName: data.originalFileName ?? null,
      mimeType: data.mimeType ?? null,
      fileSize: data.fileSize ?? null,
      fileChecksum: data.fileChecksum ?? null,
      storageProvider: data.storageProvider ?? null,
      storageRef: data.storageRef ?? null,
      sourceFileUrl: data.sourceFileUrl ?? null,
      providerUsed: data.providerUsed ?? null,
      rawText: data.rawText ?? null,
      rawProcessingResult: data.rawProcessingResult ?? null,
      normalizedInvoice: data.normalizedInvoice ?? null,
      validationResult: data.validationResult ?? null,
      linkedRecordType: data.linkedRecordType ?? null,
      linkedRecordId: data.linkedRecordId ?? null,
      errorCode: data.errorCode ?? null,
      errorMessage: data.errorMessage ?? null,
      pipelineMeta: data.pipelineMeta ?? null,
      summary: data.summary ?? null,
      startedAt: data.startedAt ?? null,
      completedAt: data.completedAt ?? null,
      taxSessionId: data.taxSessionId ?? null,
      createdAt,
      updatedAt: createdAt,
    };

    await ref.set(payload);
    return mapRecord(userId, ref.id, payload);
  }

  async getById(userId: string, scanJobId: string): Promise<ScanJobRecord | null> {
    const collection = scanJobsCollection(userId);
    if (!collection) return null;

    const snapshot = await collection.doc(scanJobId).get();
    if (!snapshot.exists) return null;
    return mapRecord(userId, snapshot.id, snapshot.data() as Record<string, unknown>);
  }

  async update(userId: string, scanJobId: string, patch: ScanJobPatch): Promise<ScanJobRecord> {
    const collection = scanJobsCollection(userId);
    if (!collection) {
      throw new Error('Firebase Firestore is not configured');
    }

    const ref = collection.doc(scanJobId);
    const updatePayload: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) {
        updatePayload[key] = key === 'status' ? toCanonicalScanJobStatus(value as string) : value;
      }
    }

    await ref.set(updatePayload, { merge: true });
    const snapshot = await ref.get();
    const record = mapRecord(userId, scanJobId, snapshot.data() as Record<string, unknown>);

    const pushedStatus = patch.status ? toCanonicalScanJobStatus(patch.status) as ScanJobStatus : null;
    if (pushedStatus && PUSHABLE_SCAN_STATUSES.has(pushedStatus)) {
      await notifyScanJobStatus(record).catch((error) => {
        console.warn('[scan-jobs] Failed to send scan-job notification', {
          userId,
          scanJobId,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    return record;
  }

  async findReusableByChecksum(userId: string, checksum: string): Promise<ScanJobRecord | null> {
    if (!checksum) return null;

    const collection = scanJobsCollection(userId);
    if (!collection) return null;

    const snapshot = await collection.where('fileChecksum', '==', checksum).limit(10).get();
    const match = snapshot.docs
      .map((doc) => mapRecord(userId, doc.id, doc.data() as Record<string, unknown>))
      .find((doc) => ACTIVE_REUSE_STATUSES.has(doc.status));
    return match || null;
  }

  async findLatestLinkedRecord(
    userId: string,
    linkedRecordType: FinalRecordKind,
    linkedRecordId: string,
  ): Promise<ScanJobRecord | null> {
    const collection = scanJobsCollection(userId);
    if (!collection || !linkedRecordId) return null;

    const snapshot = await collection
      .where('linkedRecordType', '==', linkedRecordType)
      .where('linkedRecordId', '==', linkedRecordId)
      .limit(10)
      .get();

    const match = snapshot.docs
      .map((doc) => mapRecord(userId, doc.id, doc.data() as Record<string, unknown>))
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];

    return match || null;
  }
  async listRecent(userId: string, limit = 20): Promise<ScanJobRecord[]> {
    const collection = scanJobsCollection(userId);
    if (!collection) return [];

    const snapshot = await collection.orderBy('updatedAt', 'desc').limit(limit).get();
    return snapshot.docs.map((doc) => mapRecord(userId, doc.id, doc.data() as Record<string, unknown>));
  }

  /**
   * Jobs that never got past the fire-and-forget background stage (e.g. the
   * serverless instance was recycled before `after()` ran) or were left mid-
   * pipeline by a crash. Queried per-status to avoid needing a composite
   * (status `in` + `updatedAt` range) index.
   */
  async listStuckJobs(
    userId: string,
    statuses: ScanJobStatus[],
    olderThan: Date,
    limit = 25,
  ): Promise<ScanJobRecord[]> {
    const collection = scanJobsCollection(userId);
    if (!collection) return [];

    const out: ScanJobRecord[] = [];
    for (const status of statuses) {
      const snapshot = await collection
        .where('status', '==', status)
        .where('updatedAt', '<', olderThan)
        .limit(limit)
        .get();
      for (const doc of snapshot.docs) {
        out.push(mapRecord(userId, doc.id, doc.data() as Record<string, unknown>));
      }
    }
    return out;
  }

}
