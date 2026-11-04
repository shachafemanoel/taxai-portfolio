import { Buffer } from 'node:buffer';
import { createFolderIfNotExist, getDriveClient, uploadFileToDrive } from '@/lib/drive/client';

export async function listDriveFolders(accessToken: string, parentId?: string | null) {
  const drive = getDriveClient(accessToken);
  const parentClause = parentId ? ` and '${parentId.replace(/'/g, "\\'")}' in parents` : '';
  const res = await drive.files.list({
    q: `mimeType = 'application/vnd.google-apps.folder' and trashed = false${parentClause}`,
    fields: 'files(id, name, webViewLink)',
    spaces: 'drive',
  });
  return { folders: res.data.files ?? [] };
}

export async function uploadDriveFile(
  accessToken: string,
  input: { fileName: string; mimeType: string; data: Buffer; parentId?: string | null },
) {
  const drive = getDriveClient(accessToken);
  const parentId = input.parentId ?? await createFolderIfNotExist(drive, 'VEGA');
  return uploadFileToDrive(drive, input.fileName, input.data, input.mimeType, parentId);
}

export async function shareDriveFile(accessToken: string, fileId: string, email: string, role = 'reader') {
  const drive = getDriveClient(accessToken);
  await drive.permissions.create({
    fileId,
    requestBody: {
      type: 'user',
      role,
      emailAddress: email,
    },
    sendNotificationEmail: false,
  });
  const file = await drive.files.get({ fileId, fields: 'id, webViewLink' });
  return { file_id: fileId, web_view_link: file.data.webViewLink ?? null };
}
