/**
 * Router-Worker-Critic Agent Pipeline — public API
 *
 * Typical usage in an API route or server action:
 *
 *   import {
 *     processFinancialDocument,
 *     mapExtractedToFirestore,
 *   } from '@/lib/ai-agents';
 *
 *   const result = await processFinancialDocument(input);
 *
 *   if (!result.success || !result.extracted) {
 *     // Router rejected or Worker/Critic hard-failed
 *     return { status: 'needs_review', error: result.error };
 *   }
 *
 *   const payload = mapExtractedToFirestore({
 *     extracted:     result.extracted,
 *     category:      result.router.category,
 *     criticVerdict: result.critic!.verdict,
 *     storedFile,          // StoredFileRef from StorageService, or null
 *     rawText: input.rawText,
 *   });
 *
 *   // category decides which Firestore collection to write to:
 *   if (result.router.category === 'income') {
 *     await createInvoiceFirebase(userId, payload);
 *   } else {
 *     await createExpenseFirebase(userId, payload);
 *   }
 */

// Pipeline entry points
export { processFinancialDocument, mapExtractedToFirestore } from './orchestrator';
export type { StoredFileRef } from './orchestrator';

// Individual agents (for unit-testing each stage in isolation)
export { runRouterAgent } from './router-agent';
export { runWorkerAgent } from './worker-agent';
export { runCriticAgent, applyCorrectionPatch } from './critic-agent';

// Types
export type {
  // Pipeline I/O
  AgentPipelineInput,
  AgentPipelineResult,
  // Per-stage types
  RouterResponse,
  ExtractedFinancialData,
  CriticValidationResult,
  CriticIssue,
  // Discriminants
  DocumentCategory,
  DocumentType,
  CriticVerdict,
  CriticIssueCode,
} from './types';

// Gemini responseSchema objects (useful for tests that mock the Gemini call)
export { ROUTER_RESPONSE_SCHEMA, WORKER_RESPONSE_SCHEMA, CORRECTION_RESPONSE_SCHEMA } from './schemas';

// Zod validators (useful for testing / API routes that call agents directly)
export { RouterResponseSchema, ExtractedFinancialDataSchema, CorrectionResponseSchema } from './schemas';
