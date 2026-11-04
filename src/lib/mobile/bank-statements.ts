import { createHash } from 'node:crypto';
import { z } from 'zod';
import { users } from '@/lib/firebase/shared';

const sourceFileSchema = z.object({
  file_name: z.string().min(1).max(255),
  mime_type: z.enum([
    'text/csv',
    'application/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ]),
  checksum: z.string().regex(/^[a-f0-9]{64}$/i),
});

const bankRowSchema = z.object({
  source_row_hash: z.string().regex(/^[a-f0-9]{64}$/i),
  booking_date: z.string().datetime(),
  value_date: z.string().datetime().optional().nullable(),
  description: z.string().min(1).max(500),
  reference: z.string().max(200).optional().nullable(),
  amount_minor: z.number().int().safe(),
  currency: z.string().length(3).default('ILS'),
  account_last_four: z.string().regex(/^\d{4}$/).optional().nullable(),
});

export const bankStatementImportSchema = z.object({
  source_file: sourceFileSchema,
  institution_name: z.string().max(200).optional().nullable(),
  account_last_four: z.string().regex(/^\d{4}$/).optional().nullable(),
  rows: z.array(bankRowSchema).min(1).max(450),
});

export const bankMatchActionSchema = z.object({
  action: z.enum(['match', 'unmatch']),
  document_id: z.string().min(1).optional().nullable(),
  document_kind: z.enum(['invoice', 'expense']).optional().nullable(),
  approved_by_user: z.literal(true),
  score: z.number().min(0).max(1).optional().nullable(),
  explanation: z.string().max(500).optional().nullable(),
}).superRefine((value, context) => {
  if (value.action === 'match' && (!value.document_id || !value.document_kind)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'match requires document_id and document_kind' });
  }
});

export type BankStatementImportInput = z.infer<typeof bankStatementImportSchema>;
export type BankMatchAction = z.infer<typeof bankMatchActionSchema>;

function stableImportId(userId: string, key: string) {
  return createHash('sha256').update(`${userId}:${key}`).digest('hex').slice(0, 40);
}

export async function importBankStatement(
  userId: string,
  input: BankStatementImportInput,
  idempotencyKey?: string | null,
) {
  const user = users(userId);
  if (!user) throw new Error('Firestore is not configured');

  const importId = stableImportId(userId, idempotencyKey || input.source_file.checksum);
  const importRef = user.collection('bankStatementImports').doc(importId);
  const existing = await importRef.get();
  if (existing.exists) return serializeImport(existing.id, existing.data() || {}, true);

  const uniqueRows = new Map(input.rows.map((row) => [row.source_row_hash, row]));
  const transactionRefs = [...uniqueRows.keys()].map((hash) => user.collection('bankTransactions').doc(hash));
  const existingRows = transactionRefs.length ? await user.firestore.getAll(...transactionRefs) : [];
  const existingHashes = new Set(existingRows.filter((snapshot) => snapshot.exists).map((snapshot) => snapshot.id));
  const now = new Date();
  const batch = user.firestore.batch();

  for (const [hash, row] of uniqueRows) {
    if (existingHashes.has(hash)) continue;
    batch.create(user.collection('bankTransactions').doc(hash), {
      id: hash,
      importId,
      sourceRowHash: hash,
      transactionDate: new Date(row.booking_date),
      valueDate: row.value_date ? new Date(row.value_date) : null,
      description: row.description,
      reference: row.reference || null,
      amountMinor: row.amount_minor,
      currency: row.currency.toUpperCase(),
      cardLastFour: row.account_last_four || input.account_last_four || null,
      status: 'unmatched',
      matchedDocumentId: null,
      matchedDocumentKind: null,
      matchScore: null,
      matchExplanation: null,
      createdAt: now,
      updatedAt: now,
      isDeleted: false,
    });
  }

  const importedCount = uniqueRows.size - existingHashes.size;
  const importRecord = {
    id: importId,
    originalFileName: input.source_file.file_name,
    mimeType: input.source_file.mime_type,
    checksum: input.source_file.checksum,
    institutionName: input.institution_name || null,
    accountLastFour: input.account_last_four || null,
    status: 'imported',
    rowCount: input.rows.length,
    importedCount,
    duplicateCount: input.rows.length - importedCount,
    createdAt: now,
    updatedAt: now,
  };
  batch.create(importRef, importRecord);
  batch.create(user.collection('auditLogs').doc(), {
    action: 'bank_statement_imported',
    entityId: importId,
    counts: { rows: input.rows.length, imported: importedCount },
    createdAt: now,
  });
  await batch.commit();
  return serializeImport(importId, importRecord, false);
}

export async function getBankStatementImport(userId: string, importId: string) {
  const user = users(userId);
  if (!user) throw new Error('Firestore is not configured');
  const snapshot = await user.collection('bankStatementImports').doc(importId).get();
  return snapshot.exists ? serializeImport(snapshot.id, snapshot.data() || {}, false) : null;
}

export async function listBankTransactions(userId: string, params: {
  status?: string | null;
  importId?: string | null;
  limit: number;
}) {
  const user = users(userId);
  if (!user) throw new Error('Firestore is not configured');
  let query: FirebaseFirestore.Query = user.collection('bankTransactions').where('isDeleted', '==', false);
  if (params.status) query = query.where('status', '==', params.status);
  if (params.importId) query = query.where('importId', '==', params.importId);
  const snapshot = await query.orderBy('transactionDate', 'desc').limit(params.limit).get();
  return snapshot.docs.map((document) => serializeTransaction(document.id, document.data()));
}

export async function applyBankMatch(userId: string, transactionId: string, action: BankMatchAction) {
  const user = users(userId);
  if (!user) throw new Error('Firestore is not configured');
  const transactionRef = user.collection('bankTransactions').doc(transactionId);
  const transaction = await transactionRef.get();
  if (!transaction.exists || transaction.data()?.isDeleted) return null;

  if (action.action === 'match') {
    const collection = action.document_kind === 'invoice' ? 'invoices' : 'expenses';
    const document = await user.collection(collection).doc(action.document_id!).get();
    if (!document.exists || document.data()?.isDeleted) throw new Error('MATCH_DOCUMENT_NOT_FOUND');
  }

  const now = new Date();
  const patch = action.action === 'match'
    ? {
        status: 'matched',
        matchedDocumentId: action.document_id,
        matchedDocumentKind: action.document_kind,
        matchScore: action.score ?? null,
        matchExplanation: action.explanation ?? null,
        matchedAt: now,
        updatedAt: now,
      }
    : {
        status: 'unmatched',
        matchedDocumentId: null,
        matchedDocumentKind: null,
        matchScore: null,
        matchExplanation: null,
        matchedAt: null,
        updatedAt: now,
      };

  const batch = user.firestore.batch();
  batch.update(transactionRef, patch);
  batch.create(user.collection('auditLogs').doc(), {
    action: action.action === 'match' ? 'bank_transaction_matched' : 'bank_transaction_unmatched',
    entityId: transactionId,
    createdAt: now,
  });
  await batch.commit();
  const updated = await transactionRef.get();
  return serializeTransaction(updated.id, updated.data() || {});
}

function serializeImport(id: string, value: Record<string, any>, replayed: boolean) {
  return {
    id,
    status: value.status || 'imported',
    rowCount: Number(value.rowCount || 0),
    importedCount: Number(value.importedCount || 0),
    duplicateCount: Number(value.duplicateCount || 0),
    checksum: value.checksum || null,
    createdAt: value.createdAt?.toDate?.()?.toISOString?.() || value.createdAt?.toISOString?.() || null,
    replayed,
  };
}

function serializeTransaction(id: string, value: Record<string, any>) {
  return {
    id,
    importId: value.importId || null,
    sourceRowHash: value.sourceRowHash || id,
    bookingDate: value.transactionDate?.toDate?.()?.toISOString?.() || value.transactionDate?.toISOString?.() || null,
    valueDate: value.valueDate?.toDate?.()?.toISOString?.() || value.valueDate?.toISOString?.() || null,
    description: value.description || '',
    reference: value.reference || null,
    amountMinor: Number(value.amountMinor || 0),
    currency: value.currency || 'ILS',
    accountLastFour: value.cardLastFour || null,
    status: value.status || 'unmatched',
    matchedDocumentId: value.matchedDocumentId || null,
    matchedDocumentKind: value.matchedDocumentKind || null,
    matchScore: value.matchScore ?? null,
    matchExplanation: value.matchExplanation || null,
  };
}
