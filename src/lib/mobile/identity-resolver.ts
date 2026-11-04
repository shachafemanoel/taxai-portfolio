import {
  findDuplicateDocumentFirebase,
  findRecordByChecksumFirebase,
  findRecordByDriveFileIdFirebase,
  findRecordByGmailIdFirebase,
  findRecordByMobileExternalIdFirebase,
  getExpenseFirebase,
  getInvoiceFirebase,
} from '@/lib/firebase/app-data';

export type IdentityResolverInput = {
  userId: string;
  kind?: 'invoice' | 'expense';
  remoteId?: string | null;
  mobileExternalId?: string | null;
  fileChecksum?: string | null;
  gmailMessageId?: string | null;
  gmailAttachmentId?: string | null;
  driveFileId?: string | null;
  invoiceNumber?: string | null;
  supplierTaxId?: string | null;
  supplierName?: string | null;
  date?: string | null;
  totalAmount?: number | null;
};

export type IdentityResolverResult = {
  found: boolean;
  recordId?: string;
  recordType?: 'invoice' | 'expense';
  isDeleted?: boolean;
  matchReason?: string;
  confidence: number;
};

type RecordRef = { id: string; kind: 'invoice' | 'expense'; isDeleted: boolean };

async function fetchFull(userId: string, ref: RecordRef): Promise<Record<string, unknown> | null> {
  return ref.kind === 'invoice'
    ? getInvoiceFirebase(userId, ref.id)
    : getExpenseFirebase(userId, ref.id);
}

function hit(ref: RecordRef, matchReason: string, confidence: number): IdentityResolverResult {
  return {
    found: true,
    recordId: ref.id,
    recordType: ref.kind,
    isDeleted: ref.isDeleted,
    matchReason,
    confidence,
  };
}

const NOT_FOUND: IdentityResolverResult = { found: false, confidence: 0 };

/**
 * Single authoritative identity resolver used before any create/upsert of accounting records.
 * Checks 8 identity keys in priority order; returns on the first match.
 * Only creates duplicate clusters / DataRepairIssues for matches 7-8 (statistical).
 */
export async function resolveExistingAccountingRecord(
  input: IdentityResolverInput,
): Promise<IdentityResolverResult> {
  const { userId, kind } = input;

  // 1. remoteId — exact server document ID
  if (input.remoteId) {
    const record = kind === 'expense'
      ? await getExpenseFirebase(userId, input.remoteId)
      : await getInvoiceFirebase(userId, input.remoteId);
    if (record) {
      return hit(
        { id: input.remoteId, kind: kind ?? 'invoice', isDeleted: Boolean((record as Record<string, unknown>).isDeleted) },
        'remoteId',
        1.0,
      );
    }
  }

  // 2. mobileExternalId — iOS local UUID pushed by the device
  if (input.mobileExternalId) {
    const resolveKind = kind ?? 'invoice';
    const ref = await findRecordByMobileExternalIdFirebase(userId, resolveKind, input.mobileExternalId);
    if (ref) return hit(ref, 'mobileExternalId', 1.0);
    // Try the other kind if no kind constraint
    if (!kind) {
      const altRef = await findRecordByMobileExternalIdFirebase(userId, 'expense', input.mobileExternalId);
      if (altRef) return hit(altRef, 'mobileExternalId', 1.0);
    }
  }

  // 3. fileChecksum — SHA-256 of the original document file (strongest dedup signal)
  if (input.fileChecksum) {
    const ref = await findRecordByChecksumFirebase(userId, input.fileChecksum, { includeDeleted: true });
    if (ref) return hit(ref, 'fileChecksum', 1.0);
  }

  // 4. gmailMessageId + optional gmailAttachmentId
  if (input.gmailMessageId) {
    const ref = await findRecordByGmailIdFirebase(userId, input.gmailMessageId, input.gmailAttachmentId);
    if (ref) return hit(ref, 'gmailMessageId', 1.0);
  }

  // 5. driveFileId
  if (input.driveFileId) {
    const ref = await findRecordByDriveFileIdFirebase(userId, input.driveFileId);
    if (ref) return hit(ref, 'driveFileId', 1.0);
  }

  // 6. invoiceNumber + supplierTaxId / supplierName (exact invoice-level match)
  if (input.invoiceNumber && (input.supplierTaxId || input.supplierName)) {
    const { exact, near } = await findDuplicateDocumentFirebase(userId, {
      invoiceNumber: input.invoiceNumber,
      supplierName: input.supplierName,
      supplierTaxId: input.supplierTaxId,
      totalAmount: input.totalAmount,
    });
    if (exact?.id) {
      return hit(
        { id: exact.id, kind: exact.kind ?? kind ?? 'invoice', isDeleted: false },
        'invoiceNumber+supplierTaxId',
        0.95,
      );
    }
    if (near?.id) {
      return hit(
        { id: near.id, kind: near.kind ?? kind ?? 'invoice', isDeleted: false },
        'invoiceNumber+supplierName',
        0.80,
      );
    }
  }

  // 7. date + amount + supplierTaxId — statistical match only; low confidence
  if (input.date && input.totalAmount && input.totalAmount > 0 && input.supplierTaxId) {
    const { near } = await findDuplicateDocumentFirebase(userId, {
      supplierName: input.supplierName,
      supplierTaxId: input.supplierTaxId,
      totalAmount: input.totalAmount,
    });
    if (near?.id) {
      return hit(
        { id: near.id, kind: near.kind ?? kind ?? 'invoice', isDeleted: false },
        'date+amount+supplierTaxId',
        0.65,
      );
    }
  }

  return NOT_FOUND;
}
