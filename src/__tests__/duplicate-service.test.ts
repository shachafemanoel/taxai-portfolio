import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDuplicate } from '@/features/documents/duplicate-service';
import type { DuplicateRepository } from '@/features/documents/duplicate-service';
import type { DocumentRecord } from '@/lib/documents/document-record';

const makeDoc = (overrides: Partial<DocumentRecord> = {}): DocumentRecord => ({
  id: 'doc-1',
  userId: 'user-1',
  documentType: 'expense_invoice',
  status: 'needs_review',
  source: 'gmail',
  period: '2026-01',
  fileName: 'invoice.pdf',
  filePath: 'uploads/invoice.pdf',
  fileHash: 'hash-abc',
  emailMessageId: 'msg-1',
  issuerTaxId: '123456782',
  documentNumber: 'INV-001',
  issuedAt: '2026-01-15',
  total: 1170.00,
  confidence: 0.9,
  duplicateStatus: 'unique',
  extractionSource: 'gemini',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

/** Build a stub repository. Pass any resolved values you want; others return null/[]. */
function makeRepo(overrides: Partial<DuplicateRepository> = {}): DuplicateRepository {
  return {
    findByHash: async () => null,
    findByEmailAndAttachment: async () => null,
    findByIssuerAndDocNumber: async () => null,
    listDocuments: async () => [],
    ...overrides,
  };
}

test('strategy 1 — detects duplicate by file hash', async () => {
  const repo = makeRepo({
    findByHash: async () => makeDoc({ id: 'existing-1', fileHash: 'known-hash' }),
  });

  const result = await checkDuplicate({ userId: 'user-1', fileHash: 'known-hash' }, repo);

  assert.equal(result.status, 'duplicate');
  assert.equal(result.matchedId, 'existing-1');
});

test('strategy 2 — detects duplicate by email message ID + filename', async () => {
  const repo = makeRepo({
    findByEmailAndAttachment: async () => makeDoc({ id: 'existing-2' }),
  });

  const result = await checkDuplicate(
    { userId: 'user-1', fileHash: 'new-hash', emailMessageId: 'known-msg', fileName: 'known.pdf' },
    repo,
  );

  assert.equal(result.status, 'duplicate');
  assert.equal(result.matchedId, 'existing-2');
});

test('strategy 3 — detects duplicate by issuer tax ID + document number', async () => {
  const repo = makeRepo({
    findByIssuerAndDocNumber: async () => makeDoc({ id: 'existing-3' }),
  });

  const result = await checkDuplicate(
    { userId: 'user-1', fileHash: 'new-hash', issuerTaxId: '123456782', documentNumber: 'INV-KNOWN' },
    repo,
  );

  assert.equal(result.status, 'duplicate');
  assert.equal(result.matchedId, 'existing-3');
});

test('strategy 4 — possible duplicate by document number + date + total', async () => {
  const existingDoc = makeDoc({ id: 'doc-a', documentNumber: 'INV-001', issuedAt: '2026-01-15', total: 1170.00 });
  const repo = makeRepo({ listDocuments: async () => [existingDoc] });

  const result = await checkDuplicate(
    { userId: 'user-1', fileHash: 'another-new-hash', documentNumber: 'INV-001', issuedAt: '2026-01-15', total: 1170.00 },
    repo,
  );

  assert.equal(result.status, 'possible_duplicate');
  assert.equal(result.matchedId, 'doc-a');
});

test('returns unique when no strategies match', async () => {
  const result = await checkDuplicate(
    { userId: 'user-1', fileHash: 'brand-new-hash', emailMessageId: 'new-msg', fileName: 'new.pdf' },
    makeRepo(),
  );

  assert.equal(result.status, 'unique');
  assert.equal(result.matchedId, undefined);
});

test('strategy 1 takes priority — hash match wins over email match', async () => {
  const repo = makeRepo({
    findByHash: async () => makeDoc({ id: 'hash-match', fileHash: 'known-hash' }),
    findByEmailAndAttachment: async () => makeDoc({ id: 'email-match' }),
  });

  const result = await checkDuplicate(
    { userId: 'user-1', fileHash: 'known-hash', emailMessageId: 'known-msg', fileName: 'known.pdf' },
    repo,
  );

  assert.equal(result.status, 'duplicate');
  assert.equal(result.matchedId, 'hash-match');
});
