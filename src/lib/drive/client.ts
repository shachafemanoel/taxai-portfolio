import { Buffer } from 'node:buffer';
import type { drive_v3 } from 'googleapis';
import { Readable } from 'stream';
import {
  createDriveClient,
  getDriveClientForUser as getDriveClientForResolvedUser,
} from '@/lib/google/workspace';

type DriveLike = drive_v3.Drive | string;

function resolveDriveClient(drive: DriveLike) {
  return typeof drive === 'string' ? getDriveClient(drive) : drive;
}

export const getDriveClient = (accessToken: string) => {
  return createDriveClient(accessToken);
};

/**
 * Creates a Google Drive client by resolving the access token from Firebase for a given user.
 */
export const getDriveClientForUser = async (userId: string) => {
  return getDriveClientForResolvedUser(userId);
};

export const getDriveFileMetadata = async (drive: DriveLike, fileId: string) => {
  const client = resolveDriveClient(drive);
  const res = await client.files.get({
    fileId,
    fields: 'id, name, mimeType, size',
  });
  return res.data;
};

export const downloadDriveFileBuffer = async (drive: DriveLike, fileId: string) => {
  const client = resolveDriveClient(drive);
  const res = await client.files.get(
    {
      fileId,
      alt: 'media',
    },
    {
      responseType: 'arraybuffer',
    },
  );

  return Buffer.from(res.data as ArrayBuffer);
};

export const createFolderIfNotExist = async (
  drive: drive_v3.Drive,
  folderName: string,
  parentId?: string,
): Promise<string> => {
  const query = `name = '${folderName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parentId ? ` and '${parentId}' in parents` : ''}`;
  const res = await drive.files.list({ q: query, fields: 'files(id, name)' });
  
  if (res.data.files && res.data.files.length > 0) {
    return res.data.files[0].id!;
  }

  const folderMetadata = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
    parents: parentId ? [parentId] : [],
  };

  const folder = await drive.files.create({
    requestBody: folderMetadata,
    fields: 'id',
  });

  return folder.data.id!;
};

/**
 * Check if a file with the given normalized name already exists in a Drive folder
 * and optionally matches the expected checksum (stored in appProperties.vegaChecksum).
 *
 * Returns the existing file's { id, webViewLink } if found with matching checksum,
 * or null if not found / checksum mismatch (caller should proceed with upload).
 */
export const findExistingDriveFile = async (
  drive: drive_v3.Drive,
  parentId: string,
  normalizedFileName: string,
  checksum: string,
): Promise<{ id: string; webViewLink: string | null | undefined } | null> => {
  try {
    const escaped = normalizedFileName.replace(/'/g, "\\'");
    const q = `name = '${escaped}' and '${parentId}' in parents and trashed = false`;
    const res = await drive.files.list({
      q,
      fields: 'files(id, name, webViewLink, appProperties)',
      spaces: 'drive',
    });
    const files = res.data.files ?? [];
    // Prefer a file whose vegaChecksum matches exactly
    const exact = files.find(
      (f) => (f.appProperties as Record<string, string> | null)?.vegaChecksum === checksum,
    );
    if (exact?.id) return { id: exact.id, webViewLink: exact.webViewLink };
    // If exactly one file with this name exists and no checksum metadata, assume it's the same file
    // (legacy upload before appProperties were set). Return null so caller re-uploads with metadata.
    return null;
  } catch {
    // Non-fatal — caller should fall through to upload
    return null;
  }
};

export const uploadFileToDrive = async (
  drive: drive_v3.Drive,
  fileName: string,
  buffer: Buffer,
  mimeType: string,
  parentId: string,
  appProperties?: Record<string, string>,
) => {
  const fileMetadata: drive_v3.Schema$File = {
    name: fileName,
    parents: [parentId],
  };

  if (appProperties && Object.keys(appProperties).length > 0) {
    fileMetadata.appProperties = appProperties;
  }

  const media = {
    mimeType: mimeType,
    body: Readable.from(buffer),
  };

  const file = await drive.files.create({
    requestBody: fileMetadata,
    media: media,
    fields: 'id, webViewLink',
  });

  return {
    id: file.data.id!,
    webViewLink: file.data.webViewLink!,
  };
};

export const getMonthlyFolderId = async (
  drive: drive_v3.Drive,
  rootFolderId: string,
  date: Date,
): Promise<string> => {
  const year = date.getFullYear().toString();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');

  const yearFolderId = await createFolderIfNotExist(drive, year, rootFolderId);
  const monthFolderId = await createFolderIfNotExist(drive, month, yearFolderId);

  return monthFolderId;
};

/** Bi-monthly folder label e.g. 2026-01_02 for Jan–Feb. */
export function getBimonthlyFolderName(date: Date): string {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const start = m % 2 === 1 ? m : m - 1;
  const end = start + 1;
  const a = String(start).padStart(2, '0');
  const b = String(end).padStart(2, '0');
  return `${y}-${a}_${b}`;
}

export const getBimonthlyFolderId = async (
  drive: drive_v3.Drive,
  rootFolderId: string,
  date: Date,
): Promise<string> => {
  const year = date.getFullYear().toString();
  const yearFolderId = await createFolderIfNotExist(drive, year, rootFolderId);
  const cycleName = getBimonthlyFolderName(date);
  return createFolderIfNotExist(drive, cycleName, yearFolderId);
};
