import pdf from 'pdf-parse';

export const getAttachment = async (gmail: any, messageId: string, attachmentId: string) => {
  const res = await gmail.users.messages.attachments.get({
    userId: 'me',
    messageId: messageId,
    id: attachmentId,
  });
  return Buffer.from(res.data.data, 'base64');
};

export const parseInvoicePdf = async (buffer: Buffer) => {
  const data = await pdf(buffer);

  // Preserve page structure for multi-page documents so AI can correlate
  // detail pages with summary/payment pages (pdf-parse uses \f as page separator).
  if (data.numpages > 1) {
    const pages = data.text.split('\f').map((pageText, idx) => {
      const trimmed = pageText.trim();
      if (!trimmed) return null;
      return `--- עמוד ${idx + 1} / Page ${idx + 1} ---\n${trimmed}`;
    }).filter(Boolean);
    if (pages.length > 1) {
      return pages.join('\n\n');
    }
  }

  return data.text;
};

/** True when pdf-parse returned too little usable text (common for scanned/image-only PDFs). */
export function isWeakPdfExtractedText(text: string): boolean {
  const t = text.trim();
  if (t.length < 80) return true;
  const hasMoneyLike = /\d{1,7}[.,]\d{2}\b/.test(t);
  const letters = (t.match(/[a-zA-Z\u0590-\u05FF]/g) || []).length;
  if (!hasMoneyLike && letters < 25) return true;
  return false;
}

export interface InvoiceData {
  senderEmail: string;
  senderName: string;
  date: Date;
  subject: string;
  attachments: {
    id: string;
    filename: string;
    mimeType: string;
    size: number;
  }[];
}

export const extractInvoiceMetadata = (message: any): InvoiceData => {
  const headers = message.payload.headers;
  const getHeader = (name: string) => headers.find((h: any) => h.name === name)?.value || '';

  const attachments: any[] = [];
  const parts = message.payload.parts || [];

  const processPart = (part: any) => {
    if (part.filename && part.body.attachmentId) {
      attachments.push({
        id: part.body.attachmentId,
        filename: part.filename,
        mimeType: part.mimeType,
        size: part.body.size,
      });
    }
    if (part.parts) {
      part.parts.forEach(processPart);
    }
  };

  parts.forEach(processPart);

  return {
    senderEmail: getHeader('From'),
    senderName: getHeader('From').split('<')[0].trim(),
    date: new Date(getHeader('Date')),
    subject: getHeader('Subject'),
    attachments,
  };
};
