function decodeBase64Url(data: string): string {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(b64, 'base64').toString('utf8');
}

function walkParts(part: Record<string, unknown> | undefined, out: { plain: string[]; html: string[] }): void {
  if (!part) return;
  const mime = String(part.mimeType || '');
  const body = part.body as { data?: string } | undefined;
  if (body?.data) {
    const text = decodeBase64Url(body.data);
    if (mime === 'text/plain') out.plain.push(text);
    else if (mime === 'text/html') out.html.push(text);
  }
  const parts = part.parts as Record<string, unknown>[] | undefined;
  if (parts) {
    for (const p of parts) walkParts(p, out);
  }
}

/** מחלץ טקסט קריא מהודעת Gmail (format full) */
export function extractGmailPlainText(message: { payload?: Record<string, unknown>; snippet?: string | null }): string {
  const out = { plain: [] as string[], html: [] as string[] };
  walkParts(message.payload, out);
  if (out.plain.length) return out.plain.join('\n\n').trim();
  if (out.html.length) {
    return out.html
      .join('\n')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return (message.snippet || '').trim();
}
