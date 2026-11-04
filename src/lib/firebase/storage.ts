// import 'server-only';

import { getFirebaseAdminStorage } from '@/lib/firebase/admin';

export async function uploadBufferToFirebaseStorage(params: {
  userId: string;
  folder: 'invoices' | 'expenses' | 'uploads' | 'gmail' | 'text_artifacts';
  fileName: string;
  buffer: Buffer;
  contentType: string;
  /** Optional sub-path within the folder, e.g. messageId/attachmentId */
  subPath?: string;
}) {
  const storage = getFirebaseAdminStorage();
  if (!storage) {
    return null;
  }

  const bucket = storage.bucket();
  const fullPath = params.subPath
    ? `users/${params.userId}/${params.folder}/${params.subPath}`
    : `users/${params.userId}/${params.folder}/${Date.now()}-${params.fileName}`;
  const file = bucket.file(fullPath);

  await file.save(params.buffer, {
    resumable: false,
    metadata: {
      contentType: params.contentType,
    },
  });

  let publicUrl: string | null = null;
  try {
    const [signedUrl] = await file.getSignedUrl({
      action: 'read',
      expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    publicUrl = signedUrl;
  } catch {
    publicUrl = null;
  }

  return {
    path: fullPath,
    gsUrl: `gs://${bucket.name}/${fullPath}`,
    publicUrl,
  };
}

export async function deleteFromFirebaseStorage(path: string | null | undefined) {
  if (!path) return;

  const storage = getFirebaseAdminStorage();
  if (!storage) return;

  try {
    await storage.bucket().file(path).delete({ ignoreNotFound: true });
  } catch {
    // Best-effort cleanup only.
  }
}

export async function downloadBufferFromFirebaseStorage(path: string | null | undefined) {
  if (!path) return null;

  const storage = getFirebaseAdminStorage();
  if (!storage) return null;

  try {
    const [buffer] = await storage.bucket().file(path).download();
    return buffer;
  } catch {
    return null;
  }
}
