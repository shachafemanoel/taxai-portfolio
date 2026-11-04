import { Buffer } from 'node:buffer';
import { db } from '@/lib/firebase/shared';
import { getFirebaseAdminStorage } from '@/lib/firebase/admin';
import { listDocuments } from '@/lib/documents/document-repository';
import type { DocumentRecord, ExportJob } from '@/lib/documents/document-record';
import {
  generateAccountantPackage,
  previewAccountantPackage,
  type AccountantPackageDestination,
  type AccountantPackageMode,
} from '@/features/exports/accountant-package';

// ── ExportJob Firestore helpers ───────────────────────────────────────────────

function exportJobRef(userId: string, exportId: string) {
  const firestore = db();
  if (!firestore) throw new Error('Firestore not initialized');
  return firestore.collection('users').doc(userId).collection('exportJobs').doc(exportId);
}

function exportJobCollection(userId: string) {
  const firestore = db();
  if (!firestore) throw new Error('Firestore not initialized');
  return firestore.collection('users').doc(userId).collection('exportJobs');
}

function toISO(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof (val as any)?.toDate === 'function') return (val as any).toDate().toISOString();
  return String(val);
}

export async function getExportJob(userId: string, exportId: string): Promise<ExportJob | null> {
  const snap = await exportJobRef(userId, exportId).get();
  if (!snap.exists) return null;
  const d = snap.data() as Record<string, unknown>;
  return {
    id: snap.id,
    userId,
    period: String(d.period ?? ''),
    status: (d.status as ExportJob['status']) ?? 'pending',
    approvedIncome: Number(d.approvedIncome ?? 0),
    approvedExpenses: Number(d.approvedExpenses ?? 0),
    paymentReports: Number(d.paymentReports ?? 0),
    needsReview: Number(d.needsReview ?? 0),
    duplicates: Number(d.duplicates ?? 0),
    storagePath: d.storagePath ? String(d.storagePath) : undefined,
    downloadUrl: d.downloadUrl ? String(d.downloadUrl) : undefined,
    mode: d.mode === 'final' ? 'final' : d.mode === 'draft' ? 'draft' : undefined,
    taxSessionId: d.taxSessionId ? String(d.taxSessionId) : undefined,
    readiness: d.readiness as ExportJob['readiness'],
    driveFolderId: d.driveFolderId ? String(d.driveFolderId) : undefined,
    driveFolderUrl: d.driveFolderUrl ? String(d.driveFolderUrl) : undefined,
    summaryDocumentUrl: d.summaryDocumentUrl ? String(d.summaryDocumentUrl) : undefined,
    zipDownloadUrl: d.zipDownloadUrl ? String(d.zipDownloadUrl) : undefined,
    artifactManifest: Array.isArray(d.artifactManifest) ? d.artifactManifest as ExportJob['artifactManifest'] : undefined,
    warnings: Array.isArray(d.warnings) ? d.warnings as ExportJob['warnings'] : undefined,
    error: d.error ? String(d.error) : undefined,
    createdAt: toISO(d.createdAt),
    updatedAt: toISO(d.updatedAt),
  };
}

async function patchExportJob(userId: string, exportId: string, patch: Partial<ExportJob>): Promise<void> {
  await exportJobRef(userId, exportId).update({ ...patch, updatedAt: new Date().toISOString() });
}

// ── CSV generation ────────────────────────────────────────────────────────────

const CSV_COLUMNS = [
  'period', 'type', 'status', 'document_number', 'related_document_number',
  'issuer_name', 'issuer_tax_id', 'receiver_name', 'receiver_tax_id',
  'issued_at', 'subtotal', 'vat_rate', 'vat_amount', 'total',
  'withholding_tax_rate', 'withholding_tax_amount', 'net_payment', 'currency',
  'source_email', 'file_name', 'confidence', 'notes',
];

function escapeCsv(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function docToRow(doc: DocumentRecord): string {
  const values = [
    doc.period,
    doc.documentType,
    doc.status,
    doc.documentNumber ?? '',
    doc.relatedDocumentNumber ?? '',
    doc.issuerName ?? '',
    doc.issuerTaxId ?? '',
    doc.receiverName ?? '',
    doc.receiverTaxId ?? '',
    doc.issuedAt ?? '',
    doc.subtotal ?? '',
    doc.vatRate ?? '',
    doc.vatAmount ?? '',
    doc.total ?? '',
    doc.withholdingTaxRate ?? '',
    doc.withholdingTaxAmount ?? '',
    doc.netPayment ?? '',
    doc.currency ?? 'ILS',
    doc.senderEmail ?? '',
    doc.fileName,
    doc.confidence,
    doc.notes ?? '',
  ];
  return values.map(escapeCsv).join(',');
}

function buildCsv(docs: DocumentRecord[]): string {
  const header = CSV_COLUMNS.join(',');
  const rows = docs.map(docToRow);
  return [header, ...rows].join('\n');
}

function escapePdfText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildSimplePdf(title: string, lines: string[]): Buffer {
  const text = [title, ...lines].slice(0, 24);
  const content = [
    'BT',
    '/F1 12 Tf',
    '50 780 Td',
    ...text.flatMap((line, index) => [
      index === 0 ? '' : '0 -22 Td',
      `(${escapePdfText(line)}) Tj`,
    ]).filter(Boolean),
    'ET',
  ].join('\n');

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${Buffer.byteLength(content, 'utf8')} >> stream\n${content}\nendstream endobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${object}\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('');
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

// ── Firebase Storage upload ───────────────────────────────────────────────────

async function uploadCsvToStorage(
  userId: string,
  period: string,
  fileName: string,
  content: string,
): Promise<string | null> {
  const storage = getFirebaseAdminStorage();
  if (!storage) return null;

  const bucket = storage.bucket();
  const path = `exports/${userId}/${period}/${fileName}`;
  const file = bucket.file(path);

  await file.save(Buffer.from(content, 'utf8'), {
    resumable: false,
    metadata: { contentType: 'text/csv; charset=utf-8' },
  });

  try {
    const [url] = await file.getSignedUrl({
      action: 'read',
      expires: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
    });
    return url;
  } catch {
    return null;
  }
}

// ── Export orchestration ──────────────────────────────────────────────────────

export interface CreatePackageOptions {
  period: string;
  taxSessionId?: string;
  mode?: AccountantPackageMode;
  destinations?: AccountantPackageDestination[];
}

export interface AccountantPackageResult {
  exportJob: ExportJob;
  csvUrls: {
    summary?: string | null;
    reviewNeeded?: string | null;
    duplicates?: string | null;
  };
}

export type AccountantPackageFormat = 'csv' | 'json' | 'pdf';

export interface AccountantPackageFile {
  filename: string;
  contentType: string;
  content: Buffer;
}

export async function buildAccountantPackageFiles(
  userId: string,
  options: CreatePackageOptions & { formats?: AccountantPackageFormat[] },
): Promise<AccountantPackageFile[]> {
  const formats = options.formats?.length ? options.formats : ['csv', 'json', 'pdf'];
  const allDocs = await listDocuments(userId, options.period);

  const approved = allDocs.filter((d) => d.status === 'approved');
  const income = approved.filter((d) => d.documentType === 'income_invoice');
  const expenses = approved.filter((d) => d.documentType === 'expense_invoice');
  const paymentReports = approved.filter((d) => d.documentType === 'payment_report');
  const reviewNeeded = allDocs.filter((d) => d.status === 'needs_review');
  const duplicates = allDocs.filter((d) => d.status === 'duplicate');
  const summaryDocs = [...income, ...expenses, ...paymentReports];

  const files: AccountantPackageFile[] = [];
  if (formats.includes('csv')) {
    files.push({
      filename: `accountant-package-${options.period}.csv`,
      contentType: 'text/csv; charset=utf-8',
      content: Buffer.from(buildCsv(summaryDocs), 'utf8'),
    });
  }
  if (formats.includes('json')) {
    files.push({
      filename: `accountant-package-${options.period}.json`,
      contentType: 'application/json; charset=utf-8',
      content: Buffer.from(
        JSON.stringify(
          {
            period: options.period,
            counts: {
              approved_income: income.length,
              approved_expenses: expenses.length,
              payment_reports: paymentReports.length,
              needs_review: reviewNeeded.length,
              duplicates: duplicates.length,
            },
            documents: summaryDocs,
          },
          null,
          2,
        ),
        'utf8',
      ),
    });
  }
  if (formats.includes('pdf')) {
    files.push({
      filename: `accountant-package-${options.period}.pdf`,
      contentType: 'application/pdf',
      content: buildSimplePdf(`Accountant package ${options.period}`, [
        `Approved income invoices: ${income.length}`,
        `Approved expense invoices: ${expenses.length}`,
        `Payment reports: ${paymentReports.length}`,
        `Needs review: ${reviewNeeded.length}`,
        `Duplicates: ${duplicates.length}`,
      ]),
    });
  }

  return files;
}

export async function createAccountantPackage(
  userId: string,
  options: CreatePackageOptions,
): Promise<ExportJob> {
  const { period } = options;
  const mode = options.mode ?? 'draft';
  const destinations: AccountantPackageDestination[] = options.destinations?.length ? options.destinations : ['google_drive', 'zip'];
  const now = new Date().toISOString();
  const preview = await previewAccountantPackage(userId, options);
  if (mode === 'final' && !preview.readyForFinal) {
    throw Object.assign(new Error('Final package is blocked until all critical issues are resolved'), {
      status: 409,
      code: 'PACKAGE_NOT_READY',
    });
  }
  const { documents: _documents, folderName: _folderName, period: _period, taxSessionId: _session, ...readiness } = preview;

  const ref = exportJobCollection(userId).doc();
  const initialJob: Omit<ExportJob, 'id'> = {
    userId,
    period,
    status: 'pending',
    approvedIncome: 0,
    approvedExpenses: 0,
    paymentReports: 0,
    needsReview: 0,
    duplicates: 0,
    mode,
    ...(options.taxSessionId ? { taxSessionId: options.taxSessionId } : {}),
    readiness,
    warnings: readiness.warnings,
    createdAt: now,
    updatedAt: now,
  };
  await ref.set(initialJob);

  const job: ExportJob = { id: ref.id, ...initialJob };

  await runExport(userId, ref.id, { ...options, mode, destinations });
  return (await getExportJob(userId, ref.id)) ?? { ...job, status: 'failed', error: 'Export result was not persisted' };
}

async function runExport(userId: string, exportId: string, options: CreatePackageOptions): Promise<void> {
  await patchExportJob(userId, exportId, { status: 'running' });
  try {
    const generated = await generateAccountantPackage(userId, exportId, options);
    const { preview } = generated;
    const { documents: _documents, folderName: _folderName, period: _period, taxSessionId: _session, ...readiness } = preview;
    await patchExportJob(userId, exportId, {
      status: 'completed',
      approvedIncome: preview.counts.income,
      approvedExpenses: preview.counts.expenses,
      paymentReports: preview.counts.supporting,
      needsReview: preview.counts.needsReview,
      duplicates: preview.counts.duplicates,
      readiness,
      warnings: preview.warnings,
      ...(generated.driveFolderId ? { driveFolderId: generated.driveFolderId } : {}),
      ...(generated.driveFolderUrl ? { driveFolderUrl: generated.driveFolderUrl } : {}),
      ...(generated.summaryDocumentUrl ? { summaryDocumentUrl: generated.summaryDocumentUrl } : {}),
      ...(generated.zipDownloadUrl ? { zipDownloadUrl: generated.zipDownloadUrl } : {}),
      downloadUrl: generated.zipDownloadUrl ?? generated.driveFolderUrl,
      ...(generated.driveFolderId ? { storagePath: generated.driveFolderId } : {}),
      artifactManifest: generated.manifest,
    });
  } catch (err) {
    await patchExportJob(userId, exportId, {
      status: 'failed',
      error: err instanceof Error ? err.message : 'Export failed',
    }).catch(() => {});
  }
}
