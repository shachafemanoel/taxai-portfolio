import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import {
  buildReadiness,
  buildZipArchive,
  normalizeAccountantPackageRequest,
  packageFolderName,
  type PackageDocument,
} from '@/features/exports/accountant-package-core';
import { snakeCaseKeys } from '@/lib/middleware/mobile-response';

function document(overrides: Partial<PackageDocument> = {}): PackageDocument {
  return {
    id: 'invoice:income-1',
    kind: 'income',
    status: 'approved',
    documentType: 'tax_invoice_receipt',
    date: '2026-05-15',
    counterparty: 'לקוח לדוגמה',
    taxId: '500000001',
    documentNumber: '1001',
    category: null,
    net: 100,
    vat: 18,
    gross: 118,
    withholdingTax: 5,
    netPayment: 113,
    currency: 'ILS',
    duplicate: false,
    evidenceConflicts: [],
    files: [{
      id: 'file-1',
      role: 'tax_document',
      fileName: 'invoice.pdf',
      mimeType: 'application/pdf',
      checksum: 'abc',
      size: 10,
      storageProvider: 'firebase_storage',
      storagePath: 'fixture/invoice.pdf',
      storageUrl: null,
      driveFileId: null,
    }],
    reviewIssues: [],
    ...overrides,
  };
}

test('accountant package readiness separates tax documents, support, and outside-period records', () => {
  const preview = buildReadiness('2026-05/2026-06', [
    document(),
    document({
      id: 'expense:expense-1',
      kind: 'expense',
      documentNumber: '2001',
      net: 50,
      vat: 9,
      gross: 59,
      withholdingTax: 0,
    }),
    document({
      id: 'invoice:support-1',
      kind: 'supporting',
      documentType: 'payment_report',
      documentNumber: null,
      counterparty: null,
      net: 0,
      vat: 200,
      gross: 0,
      withholdingTax: 0,
    }),
    document({ id: 'expense:july', kind: 'expense', date: '2026-07-07' }),
  ]);

  assert.equal(preview.readyForFinal, true);
  assert.deepEqual(preview.counts, {
    income: 1,
    expenses: 1,
    supporting: 1,
    needsReview: 0,
    duplicates: 0,
    outsidePeriod: 1,
    missingDocuments: 0,
  });
  assert.equal(preview.totals.incomeVat, 18);
  assert.equal(preview.totals.expenseVat, 9);
  assert.equal(preview.totals.netVat, 9);
  assert.ok(preview.warnings.some((item) => item.code === 'outside_period'));
});

test('critical gaps block final readiness while HTML remains safely flagged for manual review', () => {
  const preview = buildReadiness('2026-05/2026-06', [
    document({
      status: 'needs_review',
      documentNumber: null,
      files: [{
        id: 'html-1',
        role: 'unknown',
        fileName: 'receipt.html',
        mimeType: 'text/html',
        checksum: 'def',
        size: 20,
        storageProvider: 'firebase_storage',
        storagePath: 'fixture/receipt.html',
        storageUrl: null,
        driveFileId: null,
      }],
    }),
  ], [{ id: 'expected:1', message: 'חסרה הוצאה צפויה' }]);

  assert.equal(preview.readyForFinal, false);
  assert.ok(preview.blockers.some((item) => item.code === 'needs_review'));
  assert.ok(preview.blockers.some((item) => item.code === 'document_number_missing'));
  assert.ok(preview.blockers.some((item) => item.code === 'required_document_missing'));
  assert.ok(preview.warnings.some((item) => item.code === 'manual_source_review'));
  assert.ok(preview.warnings.some((item) => item.code === 'file_role_unknown'));
});

test('folder naming and ZIP preserve the Hebrew accountant-package structure and source bytes', async () => {
  assert.equal(packageFolderName('2026-05/2026-06'), 'דיווח מס מאי-יוני 2026');
  const source = Buffer.from('synthetic invoice bytes');
  const archive = await buildZipArchive([
    { path: '01 הכנסות/invoice.pdf', buffer: source },
    { path: '02 הוצאות/expense.pdf', buffer: Buffer.from('expense') },
    { path: '03 מסמכי תמיכה/payment.html', buffer: Buffer.from('<script>never executed</script>') },
    { path: 'סיכום חשבוניות מאי-יוני 2026.pdf', buffer: Buffer.from('%PDF-fixture') },
  ]);
  const zip = new AdmZip(archive);
  const names = zip.getEntries().map((entry) => entry.entryName);
  assert.ok(names.includes('01 הכנסות/invoice.pdf'));
  assert.ok(names.includes('02 הוצאות/expense.pdf'));
  assert.ok(names.includes('03 מסמכי תמיכה/payment.html'));
  assert.ok(names.includes('סיכום חשבוניות מאי-יוני 2026.pdf'));
  const extracted = zip.readFile('01 הכנסות/invoice.pdf');
  assert.ok(extracted);
  assert.equal(createHash('sha256').update(extracted!).digest('hex'), createHash('sha256').update(source).digest('hex'));
});

test('legacy request defaults to a Drive and ZIP draft while responses stay snake_case', () => {
  assert.deepEqual(normalizeAccountantPackageRequest({ period: '2026-05/2026-06' }), {
    period: '2026-05/2026-06',
    mode: 'draft',
    destinations: ['google_drive', 'zip'],
  });
  assert.deepEqual(snakeCaseKeys({
    readyForFinal: false,
    driveFolderUrl: 'https://drive.example/folder',
    artifactManifest: [{ documentId: 'doc-1' }],
  }), {
    ready_for_final: false,
    drive_folder_url: 'https://drive.example/folder',
    artifact_manifest: [{ document_id: 'doc-1' }],
  });
});
