/**
 * Receipt Scanning API
 */

import { NextRequest, NextResponse } from 'next/server';
import { getUserSession, getSessionUserOrNull } from '@/lib/server/user-session';
import { scanReceipt, receiptToExpense } from '@/lib/receipt/scanner';
import { createExpenseFirebase } from '@/lib/firebase/app-data';
import { processDocument } from '@/lib/services/invoice-pipeline';
import { uploadBufferToFirebaseStorage } from '@/lib/firebase/storage';
import { dateToPeriod } from '@/lib/vat/normalize-vat-amounts';
import { recalculateVatSession } from '@/lib/vat/vat-session-worker';

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const user = await getSessionUserOrNull(req);
      if (!user?.id) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }

      const formData = await req.formData();
      const fileEntry = formData.get('file');
      if (!(fileEntry instanceof File)) {
        return NextResponse.json({ error: 'Image required' }, { status: 400 });
      }

      const result = await processDocument({
        source: 'camera',
        file: fileEntry,
        userId: user.id,
        accessToken: user.accessToken,
        userName: user.name,
      });

      return NextResponse.json({ result, saved: false });
    }

    const session = await getUserSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { base64Image, text, saveAsExpense = false, mimeType } = body;

    if (!base64Image) {
      return NextResponse.json({ error: 'Image required' }, { status: 400 });
    }

    const resolvedMimeType =
      typeof mimeType === 'string' ? mimeType : null;

    const scannedReceipt = await scanReceipt(base64Image, text, resolvedMimeType);

    if (saveAsExpense) {
      const raw = receiptToExpense(scannedReceipt);

      // Upload the original image to Firebase Storage for persistent file serving
      let storageUrl: string | null = null;
      let storagePath: string | null = null;
      try {
        const imageMimeType = resolvedMimeType || 'image/jpeg';
        const buffer = Buffer.from(base64Image, 'base64');
        const ext = imageMimeType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
        const uploaded = await uploadBufferToFirebaseStorage({
          userId: session.user.id,
          folder: 'uploads',
          fileName: `receipt-${Date.now()}.${ext}`,
          buffer,
          contentType: imageMimeType,
        });
        storageUrl = uploaded?.publicUrl ?? uploaded?.gsUrl ?? null;
        storagePath = uploaded?.path ?? null;
      } catch (storageErr) {
        // Non-fatal: expense is created without storage URL
        console.warn('[receipt/scan] Storage upload failed:', storageErr);
      }

      const expensePayload = {
        description: raw.description,
        amount: raw.amount,
        vat: raw.vat,
        totalAmount: raw.totalAmount,
        date: raw.date,
        category: raw.category,
        invoiceNumber: raw.invoiceNumber ?? null,
        supplierTaxId: raw.senderTaxId ?? null,
        currency: raw.currency ?? 'ILS',
        contentRaw: raw.contentRaw ?? null,
        extractionMeta: raw.extractionMeta,
        vatMeta: raw.vatMeta,
        reviewMeta: raw.reviewMeta,
        aiStatus: scannedReceipt.needsReview ? ('MANUAL_REVIEW' as const) : ('PROCESSED' as const),
        /** Explicit transaction direction — receipts scanned by the user are always outgoing expenses */
        transactionType: 'outgoing' as const,
        storageUrl,
        storagePath,
      };

      const expense = await createExpenseFirebase(session.user.id, expensePayload);

      if (raw.date) {
        const period = dateToPeriod(raw.date);
        recalculateVatSession(session.user.id, period).catch((err) => {
          console.error('[vat-session] Worker failed for manual receipt:', err);
        });
      }

      return NextResponse.json({
        scannedReceipt,
        expense,
        saved: true,
      });
    }

    return NextResponse.json({
      scannedReceipt,
      saved: false,
    });
  } catch (error) {
    console.error('Receipt Scan API Error:', error);
    return NextResponse.json(
      {
        error: 'Failed to scan receipt',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    );
  }
}
