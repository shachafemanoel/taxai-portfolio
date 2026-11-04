import {
  findByHash,
  findByEmailAndAttachment,
  findByIssuerAndDocNumber,
  listDocuments,
} from '@/lib/documents/document-repository';
import type { DocumentRecord, DuplicateStatus } from '@/lib/documents/document-record';

export interface DuplicateCheckInput {
  userId: string;
  fileHash: string;
  emailMessageId?: string;
  fileName?: string;
  issuerTaxId?: string;
  documentNumber?: string;
  relatedDocumentNumber?: string;
  issuedAt?: string;
  total?: number;
}

export interface DuplicateCheckResult {
  status: DuplicateStatus;
  matchedId?: string;
  reason?: string;
}

/** Repository interface for dependency injection in tests. */
export interface DuplicateRepository {
  findByHash(userId: string, fileHash: string): Promise<DocumentRecord | null>;
  findByEmailAndAttachment(userId: string, emailMessageId: string, fileName: string): Promise<DocumentRecord | null>;
  findByIssuerAndDocNumber(userId: string, issuerTaxId: string, documentNumber: string): Promise<DocumentRecord | null>;
  listDocuments(userId: string): Promise<DocumentRecord[]>;
}

const defaultRepo: DuplicateRepository = {
  findByHash,
  findByEmailAndAttachment,
  findByIssuerAndDocNumber,
  listDocuments,
};

/** Check if a document is a duplicate using multiple strategies, highest confidence first. */
export async function checkDuplicate(
  input: DuplicateCheckInput,
  repo: DuplicateRepository = defaultRepo,
): Promise<DuplicateCheckResult> {
  const {
    userId,
    fileHash,
    emailMessageId,
    fileName,
    issuerTaxId,
    documentNumber,
    relatedDocumentNumber,
    issuedAt,
    total,
  } = input;

  // Strategy 1: File hash match (definitive duplicate)
  const byHash = await repo.findByHash(userId, fileHash);
  if (byHash) {
    return { status: 'duplicate', matchedId: byHash.id, reason: 'Identical file hash' };
  }

  // Strategy 2: Same email + attachment name
  if (emailMessageId && fileName) {
    const byEmailAttachment = await repo.findByEmailAndAttachment(userId, emailMessageId, fileName);
    if (byEmailAttachment) {
      return {
        status: 'duplicate',
        matchedId: byEmailAttachment.id,
        reason: 'Same email message ID and attachment name',
      };
    }
  }

  // Strategy 3: Same issuer tax ID + document number (definitive)
  if (issuerTaxId && documentNumber) {
    const byIssuerDoc = await repo.findByIssuerAndDocNumber(userId, issuerTaxId, documentNumber);
    if (byIssuerDoc) {
      return {
        status: 'duplicate',
        matchedId: byIssuerDoc.id,
        reason: 'Same issuer tax ID and document number',
      };
    }
  }

  // Strategy 4: Same document number + date + total (possible duplicate)
  if (documentNumber && issuedAt && total !== undefined) {
    const all = await repo.listDocuments(userId);
    const match = all.find(
      (d) =>
        d.documentNumber === documentNumber &&
        d.issuedAt?.startsWith(issuedAt.slice(0, 10)) &&
        Math.abs((d.total ?? 0) - total) < 0.01,
    );
    if (match) {
      return {
        status: 'possible_duplicate',
        matchedId: match.id,
        reason: 'Matching document number, date, and total amount',
      };
    }
  }

  // Strategy 5: Related document number match (payment report for same invoice)
  if (relatedDocumentNumber) {
    const all = await repo.listDocuments(userId);
    const match = all.find((d) => d.documentNumber === relatedDocumentNumber);
    if (match) {
      // Related document is not a duplicate — it references another doc (payment report)
      return { status: 'unique' };
    }
  }

  return { status: 'unique' };
}
