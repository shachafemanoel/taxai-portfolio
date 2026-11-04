import { processInlineDocumentScan } from '@/lib/invoice-processing/inline-scan-service';
import type { Tool, ToolExecutionContext } from '@/agents/types';

export type ClassifyDocumentInput = {
  scanJobId: string;
  text?: string;
};

export type ClassifiedDocumentType =
  | 'invoice'
  | 'expense'
  | 'bank_statement'
  | 'other';

export interface ClassifyDocumentOutput {
  scanJobId: string;
  type: ClassifiedDocumentType;
  confidence: number;
}

export const classifyDocumentTool: Tool<ClassifyDocumentInput, ClassifyDocumentOutput> = {
  name: 'classifyDocument',
  toolType: 'classify_document',
  version: '1.0.0',

  async execute(input: ClassifyDocumentInput, ctx: ToolExecutionContext): Promise<ClassifyDocumentOutput> {
    const { scanJobId } = input;
    const result = await processInlineDocumentScan({
      userId: ctx.taxContext.userId,
      text: input.text ?? '',
      requestedKind: 'auto',
      ownerContext: {
        userNames: [ctx.taxContext.business.businessName || '', ctx.taxContext.name || ''].filter(
          Boolean,
        ) as string[],
        ownerTaxId: ctx.taxContext.business.vatNumber ?? undefined,
      },
    });

    let type: ClassifiedDocumentType = 'other';

    switch (result.resolvedKind) {
      case 'invoice':
        type = 'invoice';
        break;
      case 'expense':
        type = 'expense';
        break;
      default:
        type = 'other';
    }

    return {
      scanJobId,
      type,
      confidence: type === 'other' ? 0.5 : 0.9,
    };
  },
};

