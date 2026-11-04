import { z } from 'zod';

function snakeToCamel(key: string) {
  return key.replace(/_([a-z])/g, (_, char: string) => char.toUpperCase());
}

function camelCaseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camelCaseKeys);
  if (!value || typeof value !== 'object') return value;

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
      snakeToCamel(key),
      camelCaseKeys(entry),
    ]),
  );
}

export const mobileDocumentSourceTypeSchema = z.enum([
  'ios_scan',
  'ios_upload',
  'gmail_attachment',
  'gmail_body',
  'manual_drive_file',
  'system_generated_report',
]);

export const mobileDocumentStatusSchema = z.enum([
  'draft',
  'needsReview',
  'readyForUserApproval',
  'persisted',
  'duplicate',
  'failed',
]);

const mobileDocumentExtractedObjectSchema = z.object({
  supplierName: z.string().optional(),
  supplierTaxId: z.string().optional(),
  customerName: z.string().optional(),
  customerTaxId: z.string().optional(),
  invoiceNumber: z.string().optional(),
  documentDate: z.string().optional(),
  subtotalAmount: z.number().optional(),
  vatAmount: z.number().optional(),
  totalAmount: z.number().optional(),
  withholdingTaxAmount: z.number().optional(),
  currency: z.string().optional(),
  allocationNumber: z.string().optional(),
  category: z.string().optional(),
  incomeOrExpense: z.enum(['income', 'expense', 'unknown']).optional(),
});

export const mobileDocumentExtractedSchema = z.preprocess(camelCaseKeys, mobileDocumentExtractedObjectSchema);

export const mobileDuplicateCandidateSchema = z.object({
  documentId: z.string(),
  reason: z.string(),
  similarityScore: z.number().optional(),
});

export const mobileSourceFileSchema = z.object({
  fileId: z.string(),
  storagePath: z.string(),
  checksum: z.string(),
  url: z.string().nullable().optional(),
});

export const mobileDocumentProcessMetadataSchema = z.preprocess(camelCaseKeys, z.object({
  sourceType: mobileDocumentSourceTypeSchema.default('ios_upload'),
  taxSessionId: z.string().trim().optional(),
  documentTypeHint: z.string().trim().optional(),
  ownerTaxId: z.string().trim().optional(),
  sourceExternalId: z.string().trim().optional(),
  gmailMessageId: z.string().trim().optional(),
  gmailThreadId: z.string().trim().optional(),
  gmailAttachmentId: z.string().trim().optional(),
}));

export const mobileDocumentPreviewSchema = z.object({
  ok: z.boolean(),
  documentId: z.string().optional(),
  scanJobId: z.string().optional(),
  status: mobileDocumentStatusSchema,
  extracted: mobileDocumentExtractedSchema,
  confidence: z.record(z.string(), z.number()),
  reviewReasons: z.array(z.string()),
  duplicateCandidates: z.array(mobileDuplicateCandidateSchema),
  sourceFile: mobileSourceFileSchema.optional(),
  rawExtractionRef: z.string().optional(),
  linkedRecordId: z.string().optional(),
  linkedRecordType: z.enum(['invoice', 'expense']).optional(),
});

export const mobileDocumentApproveSchema = z.preprocess(camelCaseKeys, z.object({
  extracted: mobileDocumentExtractedObjectSchema.partial().optional(),
  markPersonal: z.boolean().optional(),
  markDuplicate: z.boolean().optional(),
}));

export type MobileDocumentSourceType = z.infer<typeof mobileDocumentSourceTypeSchema>;
export type MobileDocumentProcessMetadata = z.infer<typeof mobileDocumentProcessMetadataSchema>;
export type MobileDocumentPreview = z.infer<typeof mobileDocumentPreviewSchema>;
export type MobileDocumentApproveInput = z.infer<typeof mobileDocumentApproveSchema>;
