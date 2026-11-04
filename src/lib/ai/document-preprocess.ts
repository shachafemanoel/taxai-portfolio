import { ai, GEMINI_FLASH } from '@/lib/ai/genkit';
import { isWeakPdfExtractedText, parseInvoicePdf } from '@/lib/gmail/parser';
import { preprocessInvoiceImage } from '@/lib/ai/image-preprocess';

export type PreprocessedDocument = {
  buffer: Buffer;
  mimeType: string;
  rawText: string;
  base64Image?: string;
  pdfDataUrl?: string;
  textSource: 'none' | 'image_ocr' | 'pdf_native' | 'pdf_ocr' | 'pdf_native+ocr';
};

function normalizeForCompare(text: string) {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function combineDocumentTexts(primary: string, secondary: string) {
  const a = primary.trim();
  const b = secondary.trim();

  if (!a) return b;
  if (!b) return a;

  const na = normalizeForCompare(a);
  const nb = normalizeForCompare(b);

  if (na === nb) return a.length >= b.length ? a : b;
  if (na.includes(nb)) return a;
  if (nb.includes(na)) return b;

  return `${a}\n\n--- OCR ---\n${b}`;
}

const OCR_INSTRUCTION =
  'Extract all visible text from this Israeli invoice/receipt document.\n' +
  'Requirements:\n' +
  '- Preserve Hebrew and English exactly as they appear.\n' +
  '- Keep numbers, tax IDs, dates, invoice numbers, VAT labels, totals, and line items.\n' +
  '- IMPORTANT — bidirectional text: Israeli receipts mix Hebrew (right-to-left) and\n' +
  '  numbers/English (left-to-right) on the same line. OCR engines often reverse reading\n' +
  '  order on these lines. Always verify that amounts appear next to the correct line items\n' +
  '  and that dates (DD/MM/YYYY format) are not misordered.\n' +
  '- Preserve line breaks and reading order as well as possible for RTL/LTR mixed content.\n' +
  '- Do not summarize, translate, explain, or return JSON.\n' +
  '- Output plain text only.';

async function extractTextWithGemini(params: {
  base64Image?: string;
  imageMimeType?: string;
  pdfDataUrl?: string;
  pdfFilename?: string;
  existingText?: string;
}): Promise<string> {
  const hintText = params.existingText?.trim()
    ? `\nExisting extracted text hint (may be partial or noisy):\n---\n${params.existingText.trim()}\n---\nUse it only as a hint and correct it using the attached document.`
    : '';

  const prompt: any[] = [
    { text: OCR_INSTRUCTION },
  ];

  if (hintText) {
    prompt.push({ text: hintText });
  }

  if (params.base64Image) {
    const mime = params.imageMimeType?.startsWith('image/') ? params.imageMimeType : 'image/jpeg';
    prompt.push({
      media: {
        contentType: mime,
        url: `data:${mime};base64,${params.base64Image}`,
      },
    });
  } else if (params.pdfDataUrl) {
    prompt.push({
      media: {
        contentType: 'application/pdf',
        url: params.pdfDataUrl,
      },
    });
  }

  const result = await ai.generate({
    model: GEMINI_FLASH,
    prompt,
    system: 'You are an OCR engine for Israeli receipts and invoices. Return only the document text, with no commentary.',
  });

  return result.text?.trim() || '';
}

export async function extractTextFromImageForAnalysis(
  base64Image: string,
  imageMimeType = 'image/jpeg',
  existingText = '',
) {
  try {
    const ocrText = await extractTextWithGemini({ base64Image, imageMimeType, existingText });
    return combineDocumentTexts(existingText, ocrText);
  } catch (error) {
    console.warn('[document-preprocess] image OCR failed:', error);
    return existingText.trim();
  }
}

export async function preprocessDocumentForAnalysis(params: {
  buffer: Buffer;
  mimeType: string;
  filename?: string;
}): Promise<PreprocessedDocument> {
  if (params.mimeType === 'application/pdf') {
    let nativeText = '';

    try {
      nativeText = await parseInvoicePdf(params.buffer);
    } catch (error) {
      console.warn('[document-preprocess] pdf native extraction failed:', error);
    }

    const pdfDataUrl = `data:application/pdf;base64,${params.buffer.toString('base64')}`;
    let ocrText = '';

    if (!nativeText.trim() || isWeakPdfExtractedText(nativeText)) {
      try {
        ocrText = await extractTextWithGemini({
          pdfDataUrl,
          pdfFilename: params.filename,
          existingText: nativeText,
        });
      } catch (error) {
        console.warn('[document-preprocess] pdf OCR failed:', error);
      }
    }

    const rawText = combineDocumentTexts(nativeText, ocrText);
    const textSource =
      nativeText.trim() && ocrText.trim()
        ? 'pdf_native+ocr'
        : ocrText.trim()
          ? 'pdf_ocr'
          : nativeText.trim()
            ? 'pdf_native'
            : 'none';

    return {
      buffer: params.buffer,
      mimeType: params.mimeType,
      rawText,
      pdfDataUrl,
      textSource,
    };
  }

  const preprocessed = await preprocessInvoiceImage(params.buffer, params.mimeType);
  const base64Image = preprocessed.buffer.toString('base64');
  const rawText = await extractTextFromImageForAnalysis(base64Image, preprocessed.mimeType);

  return {
    buffer: preprocessed.buffer,
    mimeType: preprocessed.mimeType,
    rawText,
    base64Image,
    textSource: rawText.trim() ? 'image_ocr' : 'none',
  };
}
