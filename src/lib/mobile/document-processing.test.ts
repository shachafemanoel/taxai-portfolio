import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mobileDocumentApproveSchema,
  mobileDocumentProcessMetadataSchema,
  mobileDocumentPreviewSchema,
} from './document-processing-schemas';
import { mapScanJobToMobilePreview } from './document-processing';

const baseScanJob = {
  id: 'scan_1',
  userId: 'user_1',
  status: 'needs_review',
  originalFileName: 'invoice.pdf',
  mimeType: 'application/pdf',
  fileChecksum: 'checksum-1',
  storageRef: 'users/user_1/scans/invoice.pdf',
  normalizedInvoice: {
    invoiceNumber: 'INV-100',
    invoiceDate: '2026-05-01',
    issuerName: 'Supplier Ltd',
    issuerTaxId: '515151515',
    recipientName: 'Owner Ltd',
    recipientTaxId: '123456789',
    subtotal: 100,
    taxAmount: 18,
    totalAmount: 118,
    currency: 'ILS',
    confidence: {
      ocr: 0.93,
      postProcess: 0.91,
    },
  },
  resolvedKind: 'expense',
  validationResult: {
    status: 'approved',
    issues: [],
    warnings: [],
  },
};

test('mobile document metadata schema accepts canonical source types and rejects unknown values', () => {
  assert.equal(mobileDocumentProcessMetadataSchema.parse({ sourceType: 'ios_scan' }).sourceType, 'ios_scan');
  assert.equal(mobileDocumentProcessMetadataSchema.parse({}).sourceType, 'ios_upload');
  assert.equal(mobileDocumentProcessMetadataSchema.safeParse({ sourceType: 'drive_auto_import' }).success, false);
});

test('mobile document preview schema preserves backend-owned review fields', () => {
  const preview = mobileDocumentPreviewSchema.parse({
    ok: true,
    documentId: 'scan_1',
    scanJobId: 'scan_1',
    status: 'needsReview',
    extracted: {
      invoiceNumber: 'INV-100',
      totalAmount: 118,
      incomeOrExpense: 'expense',
    },
    confidence: { extraction: 0.91 },
    reviewReasons: ['missing_supplier_tax_id'],
    duplicateCandidates: [{ documentId: 'scan_0', reason: 'checksum match', similarityScore: 1 }],
    sourceFile: {
      fileId: 'scan_1',
      storagePath: 'users/user_1/scans/invoice.pdf',
      checksum: 'checksum-1',
    },
    rawExtractionRef: 'scanJobs/scan_1/raw',
  });

  assert.equal(preview.status, 'needsReview');
  assert.equal(preview.duplicateCandidates[0]?.documentId, 'scan_0');
  assert.equal(preview.rawExtractionRef, 'scanJobs/scan_1/raw');
});

test('mapScanJobToMobilePreview returns readyForUserApproval for clean candidates without persisting a record', () => {
  const preview = mapScanJobToMobilePreview(baseScanJob as never);

  assert.equal(preview.status, 'readyForUserApproval');
  assert.equal(preview.linkedRecordId, undefined);
  assert.equal(preview.extracted.invoiceNumber, 'INV-100');
  assert.equal(preview.extracted.incomeOrExpense, 'expense');
  assert.equal(preview.sourceFile?.checksum, 'checksum-1');
});

test('mapScanJobToMobilePreview marks duplicate candidates before approval', () => {
  const preview = mapScanJobToMobilePreview({
    ...baseScanJob,
    validationResult: {
      status: 'needs_review',
      issues: [],
      warnings: [{ code: 'duplicate_invoice_number', message: 'Duplicate invoice number' }],
    },
  } as never);

  assert.equal(preview.status, 'duplicate');
  assert.equal(preview.duplicateCandidates.length, 1);
});

test('mobile approval schema supports edited fields and explicit user rejection states', () => {
  const approve = mobileDocumentApproveSchema.parse({
    extracted: {
      supplierTaxId: '515151515',
      totalAmount: 118,
    },
  });
  const markDuplicate = mobileDocumentApproveSchema.parse({ markDuplicate: true });

  assert.equal(approve.extracted?.supplierTaxId, '515151515');
  assert.equal(markDuplicate.markDuplicate, true);
});
