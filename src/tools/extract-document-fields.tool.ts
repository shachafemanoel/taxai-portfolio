import { processInlineDocumentScan } from '@/lib/invoice-processing/inline-scan-service';
import type { Tool, ToolExecutionContext } from '@/agents/types';

export interface ExtractDocumentFieldsInput {
  text: string;
  base64Image?: string;
  imageMimeType?: string;
  pdfDataUrl?: string;
}

export interface ExtractedDocumentFieldsOutput {
  normalizedInvoice: {
    supplierName?: string | null;
    issuerName?: string | null;
    issuerTaxId?: string | null;
    recipientName?: string | null;
    recipientTaxId?: string | null;
    totalAmount?: number | null;
    vatAmount?: number | null;
    amount?: number | null;
    currency?: string | null;
    issueDate?: string | null;
    invoiceNumber?: string | null;
    [key: string]: unknown;
  };
  resolvedKind: string;
  classificationHint?: string;
}

export const extractDocumentFieldsTool: Tool<
  ExtractDocumentFieldsInput,
  ExtractedDocumentFieldsOutput
> = {
  name: 'extractDocumentFields',
  toolType: 'extract_document_fields',
  version: '1.0.0',

  async execute(
    input: ExtractDocumentFieldsInput,
    ctx: ToolExecutionContext,
  ): Promise<ExtractedDocumentFieldsOutput> {
    const { taxContext } = ctx;

    const result = await processInlineDocumentScan({
      userId: taxContext.userId,
      text: input.text,
      base64Image: input.base64Image,
      imageMimeType: input.imageMimeType,
      pdfDataUrl: input.pdfDataUrl,
      ownerContext: {
        userNames: [taxContext.business.businessName || '', taxContext.name || ''].filter(
          Boolean,
        ) as string[],
        ownerTaxId: taxContext.business.vatNumber ?? undefined,
      },
    });

    const ni = (result.normalizedInvoice ?? {}) as unknown as Record<string, unknown>;

    return {
      normalizedInvoice: {
        supplierName: (ni.supplierName as string | null | undefined) ?? null,
        issuerName: (ni.issuerName as string | null | undefined) ?? null,
        issuerTaxId: (ni.issuerTaxId as string | null | undefined) ?? null,
        recipientName: (ni.recipientName as string | null | undefined) ?? null,
        recipientTaxId: (ni.recipientTaxId as string | null | undefined) ?? null,
        totalAmount: (ni.totalAmount as number | null | undefined) ?? null,
        vatAmount: (ni.vatAmount as number | null | undefined) ?? null,
        amount: (ni.amount as number | null | undefined) ?? null,
        currency: (ni.currency as string | null | undefined) ?? null,
        issueDate: (ni.issueDate as string | null | undefined) ?? null,
        invoiceNumber: (ni.invoiceNumber as string | null | undefined) ?? null,
        ...ni,
      },
      resolvedKind: result.resolvedKind,
      classificationHint: result.classificationHint,
    };
  },
};
