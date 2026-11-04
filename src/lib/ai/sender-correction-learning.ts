/**
 * Sender Correction Learning
 *
 * When a user manually corrects a document (category, type, supplier name),
 * this module updates the corresponding RegularSender profile so future
 * imports from the same sender auto-apply the correction.
 */

import {
  findRegularSenderByEmail,
  upsertRegularSenderByEmail,
  setRegularSender,
} from '@/lib/firebase/firestore-repository';

export interface CorrectionEvent {
  userId: string;
  documentId: string;
  senderEmail?: string | null;
  supplierName?: string | null;
  correctedFields: {
    category?: string;
    senderType?: 'income' | 'expense';
    supplierName?: string;
    taxId?: string;
  };
}

export async function applyCorrectionToSenderProfile(event: CorrectionEvent): Promise<boolean> {
  const { userId, senderEmail, supplierName, correctedFields } = event;
  if (!senderEmail && !supplierName) return false;

  const emailKey = senderEmail?.toLowerCase().trim() || '';

  const existingSender = emailKey ? await findRegularSenderByEmail(userId, emailKey) : null;

  if (existingSender) {
    const updates: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };

    if (correctedFields.category) {
      updates.defaultCategory = correctedFields.category;
    }
    if (correctedFields.senderType) {
      updates.senderType = correctedFields.senderType;
    }
    if (correctedFields.supplierName) {
      updates.name = correctedFields.supplierName;
    }
    if (correctedFields.taxId) {
      updates.taxId = correctedFields.taxId;
    }

    // Track correction count
    const currentCorrections = (existingSender as Record<string, unknown>).correctionCount as number || 0;
    updates.correctionCount = currentCorrections + 1;
    updates.lastCorrectedAt = new Date().toISOString();

    await setRegularSender(userId, existingSender.id, updates);
    return true;
  }

  // Create new sender profile from correction
  if (emailKey || supplierName) {
    await upsertRegularSenderByEmail(userId, emailKey || `manual:${supplierName}`, {
      name: correctedFields.supplierName || supplierName || '',
      email: emailKey,
      senderType: correctedFields.senderType || 'expense',
      taxId: correctedFields.taxId || null,
      isActive: true,
    });
    return true;
  }

  return false;
}

/**
 * Given a sender email or name, retrieve any learned defaults.
 * Returns null if no profile exists.
 */
export async function getLearnedDefaults(
  userId: string,
  senderEmail?: string | null,
): Promise<{
  category?: string;
  senderType?: string;
  supplierName?: string;
  taxId?: string;
} | null> {
  if (!senderEmail) return null;

  const sender = await findRegularSenderByEmail(userId, senderEmail.toLowerCase().trim());
  if (!sender) return null;

  const data = sender as Record<string, unknown>;
  return {
    category: data.defaultCategory as string | undefined,
    senderType: data.senderType as string | undefined,
    supplierName: data.name as string | undefined,
    taxId: data.taxId as string | undefined,
  };
}
