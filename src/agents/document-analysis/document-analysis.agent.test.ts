import test from 'node:test';
import assert from 'node:assert/strict';

test('deriveRequiresReview flags low confidence and missing fields', async () => {
  const { deriveRequiresReview } = await import('@/agents/document-analysis/document-analysis.agent');

  const requiresReview = deriveRequiresReview(
    { type: 'invoice', confidence: 0.6 },
    {
      normalizedInvoice: {
        supplierName: null,
        invoiceNumber: null,
        issueDate: null,
        totalAmount: 0,
        amount: 10,
        vatAmount: null,
        currency: 'ILS',
      },
      resolvedKind: 'invoice',
    } as any,
  );

  assert.equal(requiresReview, true);
});

test('documentAnalysisAgent calls classify then extract', async () => {
  const calls: string[] = [];

  const { createDocumentAnalysisAgent } = await import('@/agents/document-analysis/document-analysis.agent');

  const agent = createDocumentAnalysisAgent({
    scanJobRepo: {
      getById: async () => ({ id: 'sj1', userId: 'u1', rawText: 'hello' }),
    } as any,
    classifyTool: { name: 'classifyDocument', toolType: 'classify_document', version: '1.0.0' } as any,
    extractTool: { name: 'extractDocumentFields', toolType: 'extract_document_fields', version: '1.0.0' } as any,
    ensureAgentContext: async (_agent: any, ctx: any) => ({
      ...ctx,
      taxContext: { ...ctx.taxContext, taxSessionId: ctx.taxContext.taxSessionId ?? 'ts1' },
    }),
    runAgentWithLifecycle: async (_agent: any, _input: any, ctx: any, runner: any) => runner({ ...ctx, agentRunId: 'ar1' }),
    runToolWithLifecycle: (async (tool: any) => {
      calls.push(tool.name);
      if (tool.name === 'classifyDocument') {
        return { scanJobId: 'sj1', type: 'invoice', confidence: 0.9 };
      }
      return {
        normalizedInvoice: { supplierName: 'X', invoiceNumber: '1', issueDate: '2026-01-01', totalAmount: 100, amount: 80 },
        resolvedKind: 'invoice',
      };
    }) as any,
  });

  const out = await agent.run(
    { scanJobId: 'sj1' },
    {
      taxContext: {
        userId: 'u1',
        roles: ['owner'],
        business: { businessId: 'u1', country: 'IL' },
        requestId: 'req1',
        dataSource: 'prisma',
        filingType: 'vat',
      } as any,
      traceId: 'req1',
      triggerSource: 'http',
    },
  );

  assert.deepEqual(calls, ['classifyDocument', 'extractDocumentFields']);
  assert.equal(out.taxSessionId, 'ts1');
  assert.equal(out.classification.type, 'invoice');
});

