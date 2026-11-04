import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { Readable } from 'node:stream';
import type { drive_v3 } from 'googleapis';
import { listDocuments } from '@/lib/documents/document-repository';
import type {
  AccountantPackageArtifact,
  AccountantPackageReadiness,
  DocumentRecord,
} from '@/lib/documents/document-record';
import { evidenceConflictsForRecord, relatedFilesFromRecord, type RelatedFile } from '@/lib/documents/related-files';
import { getDriveClientForUser } from '@/lib/drive/client';
import { downloadBufferFromFirebaseStorage } from '@/lib/firebase/storage';
import { getFirebaseAdminStorage } from '@/lib/firebase/admin';
import { getGoogleDriveFolderIdFromEnv } from '@/lib/env/server-app-hosting-env';
import { getDocumentWorkspace } from '@/lib/session/document-workspace-service';
import { resolveDocumentRef } from '@/lib/mobile/related-file-service';
import { getAccountantReportData } from '@/lib/reports/generator';
import { getSettingsFirebase } from '@/lib/firebase/app-data';
import {
  ACCOUNTANT_PACKAGE_FOLDERS as FOLDERS,
  buildReadiness,
  buildZipArchive,
  isOutsidePackagePeriod as isOutsidePeriod,
  packageFolderName,
  type PackageDocument,
  type PackageKind,
  type SourceFile,
  type AccountantPackageDestination,
  type AccountantPackageMode,
} from '@/features/exports/accountant-package-core';

export { buildReadiness, buildZipArchive, packageFolderName } from '@/features/exports/accountant-package-core';
export type { PackageDocument } from '@/features/exports/accountant-package-core';

export type { AccountantPackageMode, AccountantPackageDestination } from '@/features/exports/accountant-package-core';

export interface AccountantPackageOptions {
  period: string;
  taxSessionId?: string;
  mode?: AccountantPackageMode;
  destinations?: AccountantPackageDestination[];
}

export interface AccountantPackagePreview extends AccountantPackageReadiness {
  period: string;
  taxSessionId?: string;
  folderName: string;
  documents: PackageDocument[];
}

export interface GeneratedAccountantPackage {
  preview: AccountantPackagePreview;
  driveFolderId?: string;
  driveFolderUrl?: string;
  summaryDocumentUrl?: string;
  zipDownloadUrl?: string;
  manifest: AccountantPackageArtifact[];
}

function number(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value: unknown): string | null {
  const normalized = String(value ?? '').trim();
  return normalized || null;
}

function isoDate(value: unknown): string | null {
  if (!value) return null;
  const candidate = typeof (value as { toDate?: () => Date })?.toDate === 'function'
    ? (value as { toDate: () => Date }).toDate()
    : new Date(String(value));
  return Number.isNaN(candidate.getTime()) ? null : candidate.toISOString().slice(0, 10);
}

function sanitizeFileName(value: string, fallback: string) {
  const cleaned = value.trim().replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').slice(0, 140);
  return cleaned || fallback;
}

function safeAppProperty(value: string) {
  return value.replace(/[^a-zA-Z0-9_.:-]/g, '-').slice(0, 120);
}

function checksum(buffer: Buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function sourceFile(file: RelatedFile): SourceFile {
  return {
    id: file.id,
    role: file.role,
    fileName: file.originalFileName,
    mimeType: file.mimeType,
    checksum: file.checksum,
    size: file.size,
    storageProvider: file.storageProvider,
    storagePath: file.storagePath,
    storageUrl: file.storageUrl,
    driveFileId: file.driveFileId,
  };
}

function kindForRecord(kind: 'invoice' | 'expense', documentType: string): PackageKind {
  return documentType === 'payment_report' || documentType === 'supporting'
    ? 'supporting'
    : kind === 'invoice' ? 'income' : 'expense';
}

function fromAccountingRecord(
  id: string,
  kind: 'invoice' | 'expense',
  record: Record<string, unknown>,
  status: string,
  reviewIssues: string[],
): PackageDocument {
  const documentType = text(record.documentType) ?? (kind === 'invoice' ? 'income_invoice' : 'expense_invoice');
  const gross = number(record.totalAmount ?? record.total);
  const vat = number(record.vat ?? record.vatAmount);
  const net = number(record.amount ?? record.subtotal) || Math.max(0, gross - vat);
  const withholdingTax = number(record.withholdingTax ?? record.withholdingTaxAmount);
  return {
    id,
    kind: kindForRecord(kind, documentType),
    status,
    documentType,
    date: isoDate(record.date ?? record.invoiceDate ?? record.documentDate ?? record.createdAt),
    counterparty: text(kind === 'invoice'
      ? record.senderName ?? record.customerName
      : record.supplierName ?? record.description),
    taxId: text(kind === 'invoice' ? record.senderTaxId : record.supplierTaxId),
    documentNumber: text(record.invoiceNumber ?? record.documentNumber),
    category: text(record.category),
    net,
    vat,
    gross,
    withholdingTax,
    netPayment: record.netPayment == null ? null : number(record.netPayment),
    currency: text(record.currency) ?? 'ILS',
    duplicate: Boolean(record.duplicateGroupId || record.duplicateStatus === 'duplicate'),
    evidenceConflicts: evidenceConflictsForRecord(record),
    files: relatedFilesFromRecord(record).map(sourceFile),
    reviewIssues,
  };
}

function fromLegacyDocument(doc: DocumentRecord): PackageDocument {
  const file: SourceFile | null = doc.filePath || doc.fileName ? {
    id: doc.id,
    role: doc.documentType === 'payment_report' ? 'supporting' : 'tax_document',
    fileName: doc.fileName || `${doc.id}.pdf`,
    mimeType: doc.fileName.endsWith('.html') ? 'text/html' : 'application/pdf',
    checksum: doc.fileHash,
    size: 0,
    storageProvider: doc.filePath ? 'firebase_storage' : 'none',
    storagePath: doc.filePath || null,
    storageUrl: null,
    driveFileId: null,
  } : null;
  return {
    id: doc.id,
    kind: doc.documentType === 'payment_report'
      ? 'supporting'
      : doc.documentType === 'income_invoice' ? 'income' : 'expense',
    status: doc.status,
    documentType: doc.documentType,
    date: isoDate(doc.issuedAt),
    counterparty: text(doc.issuerName),
    taxId: text(doc.issuerTaxId),
    documentNumber: text(doc.documentNumber),
    category: null,
    net: number(doc.subtotal),
    vat: number(doc.vatAmount),
    gross: number(doc.total),
    withholdingTax: number(doc.withholdingTaxAmount),
    netPayment: doc.netPayment ?? null,
    currency: doc.currency ?? 'ILS',
    duplicate: doc.status === 'duplicate' || doc.duplicateStatus === 'duplicate',
    evidenceConflicts: [],
    files: file ? [file] : [],
    reviewIssues: [],
  };
}

async function collectDocuments(userId: string, options: AccountantPackageOptions) {
  if (!options.taxSessionId) {
    return (await listDocuments(userId, options.period)).map(fromLegacyDocument);
  }

  const workspace = await getDocumentWorkspace(userId, options.taxSessionId);
  const records = await Promise.all(workspace.documents.flatMap((item) => {
    if (item.kind === 'scanJob') return [];
    return [(async () => {
      const resolved = await resolveDocumentRef(userId, item.id);
      if (!resolved) return null;
      return fromAccountingRecord(
        item.id,
        resolved.ref.kind,
        resolved.record,
        item.stage,
        item.review?.issues ?? item.actions.blockingReasons,
      );
    })()];
  }));
  return records.filter((item): item is PackageDocument => Boolean(item));
}

export async function previewAccountantPackage(userId: string, options: AccountantPackageOptions): Promise<AccountantPackagePreview> {
  const [documents, report] = await Promise.all([
    collectDocuments(userId, options),
    getAccountantReportData(userId, options.period),
  ]);
  return {
    period: options.period,
    ...(options.taxSessionId ? { taxSessionId: options.taxSessionId } : {}),
    folderName: packageFolderName(options.period),
    documents,
    ...buildReadiness(options.period, documents, report.missingDocumentAlerts),
  };
}

function money(value: number) {
  return new Intl.NumberFormat('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function groupByCounterparty(documents: PackageDocument[]) {
  const groups = new Map<string, PackageDocument[]>();
  for (const document of documents) {
    const key = document.counterparty ?? 'ללא שם';
    groups.set(key, [...(groups.get(key) ?? []), document]);
  }
  return groups;
}

function summaryText(preview: AccountantPackagePreview, business: { name: string | null; taxId: string | null }) {
  const lines = [
    `סיכום חשבוניות וקבלות — ${preview.folderName.replace(/^דיווח מס /, '')}`,
    [business.name, business.taxId ? `עוסק/ח.פ. ${business.taxId}` : null].filter(Boolean).join(' | '),
    `תקופת דיווח: ${preview.period}`,
    'טיוטת עבודה לרואה החשבון; הסיווג וההכרה בהוצאות כפופים לאישורו.',
    '',
    'הכנסות',
  ];
  const incomeGroups = groupByCounterparty(
    preview.documents.filter((item) => item.kind === 'income' && !isOutsidePeriod(item.date, preview.period)),
  );
  for (const [counterparty, documents] of incomeGroups) {
    lines.push(counterparty);
    for (const doc of documents) lines.push(`${doc.date ?? 'ללא תאריך'} — מסמך ${doc.documentNumber ?? 'חסר'} — לפני מע״מ ${money(doc.net)} ₪ | מע״מ ${money(doc.vat)} ₪ | כולל ${money(doc.gross)} ₪`);
  }
  lines.push(
    `סה״כ הכנסות: לפני מע״מ ${money(preview.totals.incomeNet)} ₪ | מע״מ ${money(preview.totals.incomeVat)} ₪ | כולל ${money(preview.totals.incomeGross)} ₪`,
    '',
    'הוצאות',
  );
  const expenseGroups = groupByCounterparty(
    preview.documents.filter((item) => item.kind === 'expense' && !isOutsidePeriod(item.date, preview.period)),
  );
  for (const [counterparty, documents] of expenseGroups) {
    lines.push(counterparty);
    for (const doc of documents) lines.push(`${doc.date ?? 'ללא תאריך'} — מסמך ${doc.documentNumber ?? 'חסר'} — לפני מע״מ ${money(doc.net)} ₪ | מע״מ ${money(doc.vat)} ₪ | כולל ${money(doc.gross)} ₪`);
  }
  lines.push(
    `סה״כ הוצאות: לפני מע״מ ${money(preview.totals.expenseNet)} ₪ | מע״מ ${money(preview.totals.expenseVat)} ₪ | כולל ${money(preview.totals.expenseGross)} ₪`,
    `מע״מ נטו לתקופה: ${money(preview.totals.netVat)} ₪`,
    `ניכוי מס במקור: ${money(preview.totals.withholdingTax)} ₪`,
    '',
    'מסמכי תמיכה וחריגים',
    `מסמכי תמיכה: ${preview.counts.supporting}`,
    `מסמכים מחוץ לתקופה: ${preview.counts.outsidePeriod}`,
    `דורשים בדיקה: ${preview.counts.needsReview}`,
  );
  for (const warning of preview.warnings) lines.push(`אזהרה: ${warning.message}`);
  lines.push(
    '',
    'מצב תיקיית Drive',
    `01 הכנסות — ${preview.documents.filter((doc) => doc.kind === 'income').flatMap((doc) => doc.files.filter((file) => !['supporting', 'withholding_certificate'].includes(file.role))).length} קבצים`,
    `02 הוצאות — ${preview.documents.filter((doc) => doc.kind === 'expense').flatMap((doc) => doc.files.filter((file) => !['supporting', 'withholding_certificate'].includes(file.role))).length} קבצים`,
    `03 מסמכי תמיכה — ${preview.documents.flatMap((doc) => doc.files.filter((file) => doc.kind === 'supporting' || ['supporting', 'withholding_certificate'].includes(file.role))).length} קבצים`,
  );
  return lines.join('\n');
}

function csv(preview: AccountantPackagePreview) {
  const columns = ['date', 'type', 'document_number', 'counterparty', 'tax_id', 'category', 'net', 'vat', 'gross', 'withholding_tax', 'net_payment', 'currency', 'status'];
  const escape = (value: unknown) => {
    const stringValue = String(value ?? '');
    return /[,"\n]/.test(stringValue) ? `"${stringValue.replace(/"/g, '""')}"` : stringValue;
  };
  const rows = preview.documents
    .filter((doc) => !isOutsidePeriod(doc.date, preview.period))
    .map((doc) => [doc.date, doc.kind, doc.documentNumber, doc.counterparty, doc.taxId, doc.category, doc.net, doc.vat, doc.gross, doc.withholdingTax, doc.netPayment, doc.currency, doc.status].map(escape).join(','));
  return `\uFEFF${[columns.join(','), ...rows].join('\n')}`;
}

async function loadSourceBuffer(userId: string, file: SourceFile, drive: drive_v3.Drive) {
  let buffer: Buffer | null = null;
  if (file.storageProvider === 'firebase_storage' && file.storagePath) {
    buffer = await downloadBufferFromFirebaseStorage(file.storagePath);
  } else if ((file.storageProvider === 'google_drive' || file.driveFileId) && file.driveFileId) {
    const response = await drive.files.get({ fileId: file.driveFileId, alt: 'media' }, { responseType: 'arraybuffer' });
    buffer = Buffer.from(response.data as ArrayBuffer);
  } else if (file.storageUrl?.startsWith('https://')) {
    const response = await fetch(file.storageUrl, { redirect: 'follow' });
    if (response.ok) buffer = Buffer.from(await response.arrayBuffer());
  }
  if (!buffer) throw Object.assign(new Error(`Source file is unavailable: ${file.fileName}`), { status: 409, code: 'SOURCE_UNAVAILABLE' });
  if (buffer.byteLength > 50 * 1024 * 1024) throw Object.assign(new Error(`Source file is too large: ${file.fileName}`), { status: 413, code: 'SOURCE_TOO_LARGE' });
  return buffer;
}

function fileKind(document: PackageDocument, file: SourceFile): PackageKind {
  return document.kind === 'supporting' || ['supporting', 'withholding_certificate'].includes(file.role)
    ? 'supporting'
    : document.kind;
}

function uniquePath(path: string, used: Set<string>) {
  if (!used.has(path)) {
    used.add(path);
    return path;
  }
  const dot = path.lastIndexOf('.');
  const base = dot > path.lastIndexOf('/') ? path.slice(0, dot) : path;
  const ext = dot > path.lastIndexOf('/') ? path.slice(dot) : '';
  let index = 2;
  while (used.has(`${base}-${index}${ext}`)) index++;
  const result = `${base}-${index}${ext}`;
  used.add(result);
  return result;
}

async function findFolder(drive: drive_v3.Drive, name: string, parentId: string) {
  const escaped = name.replace(/'/g, "\\'");
  const response = await drive.files.list({
    q: `name = '${escaped}' and mimeType = 'application/vnd.google-apps.folder' and '${parentId}' in parents and trashed = false`,
    fields: 'files(id,name)',
  });
  return response.data.files?.[0]?.id ?? null;
}

async function createFolder(drive: drive_v3.Drive, name: string, parentId: string) {
  const existing = await findFolder(drive, name, parentId);
  if (existing) return existing;
  const response = await drive.files.create({
    requestBody: { name, mimeType: 'application/vnd.google-apps.folder', parents: [parentId] },
    fields: 'id',
  });
  if (!response.data.id) throw new Error(`Failed to create Drive folder ${name}`);
  return response.data.id;
}

async function finalFolderName(drive: drive_v3.Drive, baseName: string, parentId: string) {
  if (!(await findFolder(drive, baseName, parentId))) return baseName;
  let version = 2;
  while (await findFolder(drive, `${baseName} - סופי ${version}`, parentId)) version++;
  return `${baseName} - סופי ${version}`;
}

async function clearManagedDraftFiles(drive: drive_v3.Drive, packageKey: string) {
  const response = await drive.files.list({
    q: `appProperties has { key='vegaPackageKey' and value='${safeAppProperty(packageKey)}' } and trashed = false`,
    fields: 'files(id)',
    pageSize: 1000,
  });
  await Promise.all((response.data.files ?? []).flatMap((file) => file.id
    ? [drive.files.update({ fileId: file.id, requestBody: { trashed: true } })]
    : []));
}

async function uploadDriveBytes(
  drive: drive_v3.Drive,
  parentId: string,
  path: string,
  buffer: Buffer,
  mimeType: string,
  packageKey: string,
  sourceId: string,
) {
  const response = await drive.files.create({
    requestBody: {
      name: path.split('/').pop(),
      parents: [parentId],
      appProperties: { vegaPackageKey: safeAppProperty(packageKey), vegaSourceId: safeAppProperty(sourceId), vegaChecksum: checksum(buffer) },
    },
    media: { mimeType, body: Readable.from(buffer) },
    fields: 'id,webViewLink',
  });
  return response.data;
}

async function createSummaryDocument(drive: drive_v3.Drive, parentId: string, name: string, content: string, packageKey: string) {
  const response = await drive.files.create({
    requestBody: {
      name,
      mimeType: 'application/vnd.google-apps.document',
      parents: [parentId],
      appProperties: { vegaPackageKey: safeAppProperty(packageKey), vegaSourceId: 'summary' },
    },
    media: { mimeType: 'text/plain; charset=utf-8', body: Readable.from(Buffer.from(content, 'utf8')) },
    fields: 'id,webViewLink',
  });
  if (!response.data.id) throw new Error('Failed to create summary document');
  const exported = await drive.files.export({ fileId: response.data.id, mimeType: 'application/pdf' }, { responseType: 'arraybuffer' });
  return { id: response.data.id, url: response.data.webViewLink ?? `https://docs.google.com/document/d/${response.data.id}`, pdf: Buffer.from(exported.data as ArrayBuffer) };
}

async function uploadZip(userId: string, period: string, exportId: string, content: Buffer) {
  const storage = getFirebaseAdminStorage();
  if (!storage) throw new Error('Firebase Storage is not configured');
  const file = storage.bucket().file(`exports/${userId}/${period}/${exportId}.zip`);
  await file.save(content, { resumable: false, metadata: { contentType: 'application/zip' } });
  const [url] = await file.getSignedUrl({ action: 'read', expires: Date.now() + 30 * 24 * 60 * 60 * 1000 });
  return url;
}

export async function generateAccountantPackage(
  userId: string,
  exportId: string,
  options: AccountantPackageOptions,
): Promise<GeneratedAccountantPackage> {
  const mode = options.mode ?? 'draft';
  const destinations = options.destinations?.length ? options.destinations : ['google_drive', 'zip'];
  const preview = await previewAccountantPackage(userId, options);
  if (mode === 'final' && !preview.readyForFinal) {
    throw Object.assign(new Error('Final package is blocked until all critical issues are resolved'), {
      status: 409,
      code: 'PACKAGE_NOT_READY',
    });
  }

  const drive = await getDriveClientForUser(userId);
  const configuredRoot = getGoogleDriveFolderIdFromEnv();
  const vegaRoot = configuredRoot || await createFolder(drive, 'VEGA', 'root');
  const rootName = mode === 'draft'
    ? `${preview.folderName} - טיוטה`
    : await finalFolderName(drive, preview.folderName, vegaRoot);
  const rootId = await createFolder(drive, rootName, vegaRoot);
  const packageKey = mode === 'draft' ? `draft:${userId}:${options.period}` : `final:${exportId}`;
  if (mode === 'draft') await clearManagedDraftFiles(drive, packageKey);

  const folderIds = {
    income: await createFolder(drive, FOLDERS.income, rootId),
    expense: await createFolder(drive, FOLDERS.expense, rootId),
    supporting: await createFolder(drive, FOLDERS.supporting, rootId),
  };
  const rawSettings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
  const summary = summaryText(preview, {
    name: text(rawSettings?.businessName ?? rawSettings?.business_name),
    taxId: text(rawSettings?.businessNumber ?? rawSettings?.business_number ?? rawSettings?.taxId ?? rawSettings?.tax_id),
  });
  const summaryName = `סיכום חשבוניות ${preview.folderName.replace(/^דיווח מס /, '')}`;
  const summaryDocument = await createSummaryDocument(drive, rootId, summaryName, summary, packageKey);
  const csvBuffer = Buffer.from(csv(preview), 'utf8');
  const usedPaths = new Set<string>();
  const entries: Array<{ path: string; buffer: Buffer }> = [
    { path: `${summaryName}.pdf`, buffer: summaryDocument.pdf },
    { path: `פירוט חשבונאי ${preview.folderName.replace(/^דיווח מס /, '')}.csv`, buffer: csvBuffer },
  ];
  const manifest: AccountantPackageArtifact[] = entries.map((entry) => ({ path: entry.path, checksum: checksum(entry.buffer), size: entry.buffer.byteLength }));

  for (const document of preview.documents) {
    if (isOutsidePeriod(document.date, preview.period)) continue;
    for (const source of document.files) {
      const buffer = await loadSourceBuffer(userId, source, drive);
      const kind = fileKind(document, source);
      const fileName = sanitizeFileName(source.fileName, `${document.id}.bin`);
      const path = uniquePath(`${FOLDERS[kind]}/${fileName}`, usedPaths);
      entries.push({ path, buffer });
      manifest.push({ path, checksum: checksum(buffer), size: buffer.byteLength, documentId: document.id });
      if (destinations.includes('google_drive')) {
        await uploadDriveBytes(drive, folderIds[kind], path, buffer, source.mimeType || 'application/octet-stream', packageKey, `${document.id}:${source.id}`);
      }
    }
  }

  let zipDownloadUrl: string | undefined;
  if (destinations.includes('zip')) {
    zipDownloadUrl = await uploadZip(userId, options.period, exportId, await buildZipArchive(entries));
  }
  return {
    preview,
    ...(destinations.includes('google_drive') ? {
      driveFolderId: rootId,
      driveFolderUrl: `https://drive.google.com/drive/folders/${rootId}`,
      summaryDocumentUrl: summaryDocument.url,
    } : {}),
    ...(zipDownloadUrl ? { zipDownloadUrl } : {}),
    manifest,
  };
}
