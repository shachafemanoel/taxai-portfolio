/** PDF or image types supported by `preprocessDocumentForAnalysis`. */
export function isScannableInvoiceAttachmentMime(mimeType: string): boolean {
  const m = (mimeType || '').toLowerCase().trim();
  if (m === 'application/pdf') return true;
  return /^image\/(jpeg|jpg|png|webp|gif|heic|heif)$/i.test(m);
}
