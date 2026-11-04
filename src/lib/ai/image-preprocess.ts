import sharp from 'sharp';

/**
 * מכין תמונת חשבונית לזיהוי: יישור לפי EXIF, הגבלת רזולוציה, המרה ל-JPEG איכותית.
 */
export async function preprocessInvoiceImage(
  buffer: Buffer,
  mimeType: string,
): Promise<{ buffer: Buffer; mimeType: string }> {
  try {
    const img = sharp(buffer).rotate();
    const maxEdge = 2400;
    const out = await img
      .resize(maxEdge, maxEdge, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer();
    return { buffer: out, mimeType: 'image/jpeg' };
  } catch {
    return { buffer, mimeType };
  }
}
