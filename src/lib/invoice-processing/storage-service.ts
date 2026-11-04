import { getSettingsFirebase } from '@/lib/firebase/app-data';
import { deleteFromFirebaseStorage, uploadBufferToFirebaseStorage } from '@/lib/firebase/storage';
import { getInvoiceProcessingConfig } from '@/lib/invoice-processing/config';
import type { StoredFileReference, UploadRequestContext, ValidatedUploadFile } from '@/lib/invoice-processing/types';
import {
  getBimonthlyFolderId,
  getBimonthlyFolderName,
  getDriveClient,
  getDriveClientForUser,
  findExistingDriveFile,
  uploadFileToDrive,
} from '@/lib/drive/client';

async function resolveDriveRootFolderId(userId: string) {
  const config = getInvoiceProcessingConfig();
  const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
  const folderId = typeof settings?.driveFolderId === 'string' ? settings.driveFolderId.trim() : '';
  return folderId || config.googleDriveFolderId;
}

export class StorageService {
  async storeUpload(
    context: UploadRequestContext,
    file: ValidatedUploadFile,
  ): Promise<StoredFileReference> {
    try {
      // 1. Try Google Drive (Primary)
      const drive = context.accessToken 
        ? getDriveClient(context.accessToken)
        : await getDriveClientForUser(context.userId).catch(() => null);

      if (drive) {
        const rootFolderId = await resolveDriveRootFolderId(context.userId);
        const now = new Date();
        const folderId = await getBimonthlyFolderId(drive, rootFolderId, now);
        if (!folderId) {
          throw new Error('Google Drive folder was not created');
        }

        // ── Idempotency: skip upload if the same file already exists in Drive ────────────────
        const existing = folderId
          ? await findExistingDriveFile(drive, folderId, file.normalizedFileName, file.checksum)
          : null;

        const year = now.getFullYear();
        const driveFolderPath = `${year}/${getBimonthlyFolderName(now)}`;

        if (existing) {
          console.log(`[StorageService] Reusing existing Drive file ${existing.id} for ${file.normalizedFileName}`);
          return {
            provider: 'google_drive' as const,
            fileName: file.normalizedFileName,
            mimeType: file.mimeType,
            storageRef: existing.id,
            sourceFileUrl: existing.webViewLink ?? null,
            driveFolderPath,
          };
        }

        const uploaded = await uploadFileToDrive(
          drive,
          file.normalizedFileName,
          file.buffer,
          file.mimeType,
          folderId,
          { vegaChecksum: file.checksum },
        );
        const year2 = now.getFullYear();
        const driveFolderPath2 = `${year2}/${getBimonthlyFolderName(now)}`;

        return {
          provider: 'google_drive',
          fileName: file.normalizedFileName,
          mimeType: file.mimeType,
          storageRef: uploaded.id ?? null,
          sourceFileUrl: uploaded.webViewLink ?? null,
          driveFolderPath: driveFolderPath2,
        };
      }
    } catch (err) {
      console.warn(`[StorageService] Google Drive upload failed for user ${context.userId}, falling back to Firebase:`, err);
    }

    // 2. Fallback to Firebase Storage
    const uploaded = await uploadBufferToFirebaseStorage({
      userId: context.userId,
      folder: 'uploads',
      fileName: file.normalizedFileName,
      buffer: file.buffer,
      contentType: file.mimeType,
    });

    if (uploaded) {
      return {
        provider: 'firebase_storage',
        fileName: file.normalizedFileName,
        mimeType: file.mimeType,
        storageRef: uploaded.path,
        sourceFileUrl: uploaded.publicUrl || uploaded.gsUrl,
      };
    }

    return {
      provider: 'none',
      fileName: file.normalizedFileName,
      mimeType: file.mimeType,
      storageRef: null,
      sourceFileUrl: null,
    };
  }

  async deleteStoredFile(
    context: UploadRequestContext,
    storedFile: Pick<StoredFileReference, 'provider' | 'storageRef'> | null | undefined,
  ) {
    if (!storedFile?.storageRef) return;

    if (storedFile.provider === 'firebase_storage') {
      await deleteFromFirebaseStorage(storedFile.storageRef);
      return;
    }

    if (storedFile.provider === 'google_drive') {
      try {
        const drive = context.accessToken
          ? getDriveClient(context.accessToken)
          : await getDriveClientForUser(context.userId).catch(() => null);

        if (drive) {
          await drive.files.delete({ fileId: storedFile.storageRef });
        }
      } catch {
        /* best-effort */
      }
    }
  }
}
