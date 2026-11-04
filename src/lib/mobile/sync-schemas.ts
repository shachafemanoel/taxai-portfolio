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

export const mobileEntitySchema = z.enum(['sessions', 'invoices', 'expenses']);
export const mobilePullEntitySchema = z.enum(['sessions', 'invoices', 'expenses', 'deleted']);

export const mobileProfileSchema = z.object({
  businessName: z.string().optional().nullable(),
  userName: z.string().optional().nullable(),
  userNameHebrew: z.string().optional().nullable(),
  taxId: z.string().optional().nullable(),
  ownerTaxId: z.string().optional().nullable(),
}).passthrough();

export const mobileTaxSessionSchema = z.object({
  id: z.string(),
  taxYear: z.number().int().optional().nullable(),
  periodStart: z.string().datetime().optional().nullable(),
  periodEnd: z.string().datetime().optional().nullable(),
  status: z.string().optional().nullable(),
});

const mobileRecordBaseSchema = z.object({
  id: z.string(),
  amount: z.number().optional().nullable(),
  vat: z.number().optional().nullable(),
  vatAmount: z.number().optional().nullable(),
  totalAmount: z.number().optional().nullable(),
  date: z.string().datetime().optional().nullable(),
  category: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  currency: z.string().optional().nullable(),
  taxSessionId: z.string().optional().nullable(),
  fileChecksum: z.string().optional().nullable(),
  schemaVersion: z.number().int().optional().nullable(),
  documentType: z.string().optional().nullable(),
  businessRelevance: z.string().optional().nullable(),
  extractionVersion: z.string().optional().nullable(),
  isDeleted: z.boolean().optional().nullable(),
});

export const mobileInvoiceSchema = mobileRecordBaseSchema.extend({
  senderName: z.string().optional().nullable(),
  customerName: z.string().optional().nullable(),
  withholdingTax: z.number().optional().nullable(),
});

export const mobileExpenseSchema = mobileRecordBaseSchema.extend({
  description: z.string().optional().nullable(),
  vendorName: z.string().optional().nullable(),
});

export const mobileTombstoneRecordSchema = z.object({
  id: z.string(),
  sourceExternalId: z.string().optional().nullable(),
  mobileExternalId: z.string().optional().nullable(),
  fileChecksum: z.string().optional().nullable(),
});

export const mobileDeletedIdsSchema = z.object({
  invoices: z.array(z.string()),
  expenses: z.array(z.string()),
  // Enriched tombstone records with identity fallback keys for client-side matching
  tombstones: z.object({
    invoices: z.array(mobileTombstoneRecordSchema),
    expenses: z.array(mobileTombstoneRecordSchema),
  }).optional(),
  pulledAt: z.string().datetime(),
});

export const mobileSyncRecordSchema = z.preprocess(camelCaseKeys, z.object({
  localId: z.string().min(1),
  remoteId: z.string().optional().nullable(),
  kind: z.enum(['invoice', 'expense']),
  title: z.string().optional().nullable(),
  counterpartyName: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  date: z.string().optional().nullable(),
  subtotal: z.number().optional().default(0),
  vatAmount: z.number().optional().default(0),
  totalAmount: z.number().optional().default(0),
  currency: z.string().optional().default('ILS'),
  category: z.string().optional().nullable(),
  taxSessionId: z.string().optional().nullable(),
  checksum: z.string().optional().nullable(),
  supplierTaxId: z.string().optional().nullable(),
  customerTaxId: z.string().optional().nullable(),
  documentType: z.string().optional().nullable(),
  businessRelevance: z.string().optional().nullable(),
  extractionVersion: z.string().optional().nullable(),
  updatedAt: z.string().optional().nullable(),
  isDeleted: z.boolean().optional().default(false),
  needsReview: z.boolean().optional().nullable(),
  reviewReasons: z.array(z.string()).optional().nullable(),
  validationNotes: z.string().optional().nullable(),
  vatPeriod: z.string().optional().nullable(),
  reportingPeriod: z.string().optional().nullable(),
  exclusionReason: z.enum(['personal', 'duplicate', 'not_tax_relevant', 'wrong_business', 'other']).optional().nullable(),
  exclusionNote: z.string().optional().nullable(),
  excludedAt: z.string().optional().nullable(),
  relatedFiles: z.array(z.object({
    id: z.string(),
    role: z.enum(['tax_document', 'payment_receipt', 'withholding_certificate', 'supporting', 'unknown']),
    originalFileName: z.string(),
    mimeType: z.string(),
    size: z.number(),
    checksum: z.string(),
    source: z.string(),
    storagePath: z.string().optional().nullable(),
    storageUrl: z.string().optional().nullable(),
    scanJobId: z.string().optional().nullable(),
    driveFileId: z.string().optional().nullable(),
    driveFileUrl: z.string().optional().nullable(),
    gmailMessageId: z.string().optional().nullable(),
    gmailThreadId: z.string().optional().nullable(),
    gmailAttachmentId: z.string().optional().nullable(),
    processingStatus: z.string(),
    isPrimary: z.boolean(),
  })).optional().nullable(),
}));

export const mobileSyncPushSchema = z.preprocess(camelCaseKeys, z.object({
  schemaVersion: z.number().int().optional().default(2),
  profile: z.object({
    businessName: z.string().optional().nullable(),
    ownerName: z.string().optional().nullable(),
    taxId: z.string().optional().nullable(),
    updatedAt: z.string().optional().nullable(),
  }).optional().nullable(),
  records: z.array(mobileSyncRecordSchema).default([]),
}));

export const mobileSyncPushResultSchema = z.object({
  localId: z.string(),
  kind: z.enum(['invoice', 'expense']),
  remoteId: z.string().nullable(),
  status: z.string(),
  taxSessionId: z.string().optional(),
});

export const mobileSyncPushResponseSchema = z.object({
  syncedAt: z.string().datetime(),
  results: z.array(mobileSyncPushResultSchema),
});

export const paginatedPullSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    entity: mobileEntitySchema,
    data: z.array(dataSchema),
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
    totalCount: z.number().int().nonnegative(),
    pulledAt: z.string().datetime(),
  });

export type MobileEntity = z.infer<typeof mobileEntitySchema>;
export type MobilePullEntity = z.infer<typeof mobilePullEntitySchema>;
export type MobileSyncPushInput = z.infer<typeof mobileSyncPushSchema>;
export type MobileSyncRecord = z.infer<typeof mobileSyncRecordSchema>;
export type MobileSyncPushResult = z.infer<typeof mobileSyncPushResultSchema>;
export type MobileTombstoneRecord = z.infer<typeof mobileTombstoneRecordSchema>;
