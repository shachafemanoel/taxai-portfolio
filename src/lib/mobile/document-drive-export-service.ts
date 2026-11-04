import {
  createFolderIfNotExist,
  findExistingDriveFile,
  getDriveClientForUser,
  uploadFileToDrive,
} from '@/lib/drive/client';
import { getGoogleDriveFolderIdFromEnv } from '@/lib/env/server-app-hosting-env';
import { relatedFilesFromRecord } from '@/lib/documents/related-files';
import { loadRelatedFile, resolveDocumentRef, saveRelatedFiles } from '@/lib/mobile/related-file-service';

function cleanFolderName(value: unknown, fallback: string) {
  const cleaned = String(value || '').trim().replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').slice(0, 100);
  return cleaned || fallback;
}

function dateString(record: Record<string, unknown>) {
  const value = record.date || record.invoiceDate || record.documentDate || record.createdAt;
  const date = value instanceof Date ? value : new Date(String(value || ''));
  return Number.isNaN(date.getTime()) ? new Date().toISOString().slice(0, 10) : date.toISOString().slice(0, 10);
}

function vatPeriodName(record: Record<string, unknown>) {
  const explicit = record.vatPeriod || record.taxPeriod;
  if (explicit) return cleanFolderName(explicit, 'VAT-period');
  const date = new Date(`${dateString(record)}T00:00:00Z`);
  const startMonth = Math.floor(date.getUTCMonth() / 2) * 2 + 1;
  return `${date.getUTCFullYear()}-${String(startMonth).padStart(2, '0')}_${String(startMonth + 1).padStart(2, '0')}`;
}

function isApproved(record: Record<string, unknown>) {
  const status = String(record.aiStatus || record.status || '').toLowerCase();
  return status === 'processed' || status === 'approved' || record.approvedAt != null;
}

export async function exportDocumentToDrive(userId: string, documentId: string) {
  const resolved = await resolveDocumentRef(userId, documentId);
  if (!resolved) return { outcome: 'not_found' as const };
  if (!isApproved(resolved.record) || resolved.record.notTaxRelevant === true) {
    return { outcome: 'not_approved' as const };
  }
  const files = relatedFilesFromRecord(resolved.record);
  if (files.length === 0) return { outcome: 'no_files' as const };

  const drive = await getDriveClientForUser(userId);
  const configuredRoot = getGoogleDriveFolderIdFromEnv();
  const rootId = configuredRoot || await createFolderIfNotExist(drive, 'VEGA', 'root');
  const periodId = await createFolderIfNotExist(drive, vatPeriodName(resolved.record), rootId);
  const counterparty = resolved.record.supplierName || resolved.record.counterpartyName || resolved.record.customerName || 'transaction';
  const invoiceNumber = resolved.record.invoiceNumber || resolved.ref.id.slice(0, 8);
  const transactionName = cleanFolderName(`${dateString(resolved.record)} ${counterparty} ${invoiceNumber}`, resolved.ref.id.slice(0, 8));
  const transactionFolderId = await createFolderIfNotExist(drive, transactionName, periodId);

  const exported = [];
  for (const file of files) {
    if (file.driveFileId && resolved.record.driveFolderId === transactionFolderId) {
      exported.push(file);
      continue;
    }
    const existing = await findExistingDriveFile(drive, transactionFolderId, file.originalFileName, file.checksum);
    const driveFile = existing ?? await (async () => {
      const loaded = await loadRelatedFile({ userId, documentId, fileId: file.id });
      if (!loaded) {
        if (file.driveFileId) return { id: file.driveFileId, webViewLink: file.driveFileUrl };
        throw new Error(`Related file ${file.id} is unavailable`);
      }
      return uploadFileToDrive(
        drive,
        file.originalFileName,
        loaded.buffer,
        file.mimeType,
        transactionFolderId,
        { vegaChecksum: file.checksum, vegaFileId: file.id },
      );
    })();
    exported.push({ ...file, driveFileId: driveFile.id, driveFileUrl: driveFile.webViewLink ?? null });
  }
  await saveRelatedFiles(userId, resolved.ref, exported, { driveFolderId: transactionFolderId });
  return { outcome: 'exported' as const, folderId: transactionFolderId, files: exported };
}
