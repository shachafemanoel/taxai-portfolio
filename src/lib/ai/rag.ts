/**
 * RAG Engine — Gemini Native via Genkit
 *
 * Embedding provider: Gemini text-embedding-004 (768 dims) via Genkit ai.embed().
 * Single AI entry point — no direct @google/generative-ai SDK imports.
 *
 * Public API:
 *  - generateEmbedding(text, taskType?)  → number[]
 *  - generateQueryEmbedding(text)        → number[]
 *  - buildEmbeddingText(...)             → string
 *  - findSimilarInvoices(embedding, userId, limit)
 *  - findSimilarDocuments(embedding, userId, limit)
 *  - storeInvoiceWithEmbedding / storeExpenseWithEmbedding
 *  - updateInvoiceEmbedding / updateExpenseEmbedding
 */

import { ai } from './genkit';
import { getGeminiEmbeddingModelId } from '@/lib/env/server-app-hosting-env';
import {
  findSimilarDocumentsFirestore,
  findSimilarInvoicesFirestore,
  patchExpenseContentAndEmbedding,
  patchInvoiceContentAndEmbedding,
} from '@/lib/firebase/firestore-repository';

/** Embedding dimensions for Gemini Embedding 001 configured at 768 dimensions. */
export const EMBEDDING_DIMENSIONS = 768;

const EMBEDDER = `googleai/${getGeminiEmbeddingModelId()}`;

/**
 * Task-type labels for Gemini Embedding.
 * These match the TaskType enum from @google/generative-ai but as plain strings
 * so we have no direct SDK dependency.
 */
type EmbedTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

/**
 * Generate a 768-dimensional embedding via Genkit ai.embed().
 * RETRIEVAL_DOCUMENT for storage; RETRIEVAL_QUERY for queries.
 */
export const generateEmbedding = async (
  text: string,
  taskType: EmbedTaskType = 'RETRIEVAL_DOCUMENT',
): Promise<number[]> => {
  const result = await ai.embed({
    embedder: EMBEDDER,
    content: text.slice(0, 8000),
    options: { taskType },
  });
  // Genkit returns Embedding[] where each Embedding has { embedding: number[], metadata? }
  return result[0].embedding;
};

/**
 * Generate a query embedding (optimized for search, not storage).
 */
export const generateQueryEmbedding = async (text: string): Promise<number[]> => {
  return generateEmbedding(text, 'RETRIEVAL_QUERY');
};

/**
 * Build a rich embedding text from invoice/expense fields.
 * Bilingual (Hebrew + English) for optimal retrieval.
 */
export function buildEmbeddingText(params: {
  senderName?: string;
  taxId?: string;
  isIncome?: boolean;
  category?: string;
  totalAmount?: number;
  currency?: string;
  period?: string;
  invoiceNumber?: string;
  description?: string;
  contentSnippet?: string;
}): string {
  const {
    senderName = '',
    taxId = '',
    isIncome,
    category = '',
    totalAmount = 0,
    currency = 'ILS',
    period = '',
    invoiceNumber = '',
    description = '',
    contentSnippet = '',
  } = params;

  const incomeLabel =
    isIncome === true ? 'הכנסה income' : isIncome === false ? 'הוצאה expense' : '';

  const parts = [
    senderName,
    taxId,
    incomeLabel,
    category,
    totalAmount > 0 ? `₪${totalAmount}` : '',
    currency !== 'ILS' ? currency : '',
    period,
    invoiceNumber ? `חשבונית ${invoiceNumber}` : '',
    description,
    contentSnippet.slice(0, 500),
  ].filter(Boolean);

  return parts.join(' | ');
}

// ── Re-export Firestore vector ops ────────────────────────────────────────────

export type SimilarInvoiceMatch = {
  id: string;
  senderName: string;
  totalAmount: number;
  date: Date;
  snippet: string | null;
  similarity: number;
};

export type SimilarDocumentMatch = SimilarInvoiceMatch & {
  table: 'invoice' | 'expense';
  classificationConfidence?: number;
};

export const findSimilarInvoices = async (
  embedding: number[],
  userId: string,
  limit: number = 5,
): Promise<SimilarInvoiceMatch[]> => {
  return findSimilarInvoicesFirestore(embedding, userId, limit);
};

export const findSimilarDocuments = async (
  embedding: number[],
  userId: string,
  limit: number = 5,
): Promise<SimilarDocumentMatch[]> => {
  return findSimilarDocumentsFirestore(embedding, userId, limit);
};

// ── Embedding storage ─────────────────────────────────────────────────────────

export const storeInvoiceWithEmbedding = async (
  invoiceId: string,
  text: string,
  userId: string,
): Promise<void> => {
  const embedding = await generateEmbedding(text, 'RETRIEVAL_DOCUMENT');
  await patchInvoiceContentAndEmbedding(userId, invoiceId, text, embedding);
};

export const updateInvoiceEmbedding = async (
  invoiceId: string,
  text: string,
  userId: string,
): Promise<void> => {
  const embedding = await generateEmbedding(text, 'RETRIEVAL_DOCUMENT');
  await patchInvoiceContentAndEmbedding(userId, invoiceId, text, embedding);
};

export const storeExpenseWithEmbedding = async (
  expenseId: string,
  text: string,
  userId: string,
): Promise<void> => {
  const embedding = await generateEmbedding(text, 'RETRIEVAL_DOCUMENT');
  await patchExpenseContentAndEmbedding(userId, expenseId, text, embedding);
};

export const updateExpenseEmbedding = async (
  expenseId: string,
  text: string,
  userId: string,
): Promise<void> => {
  const embedding = await generateEmbedding(text, 'RETRIEVAL_DOCUMENT');
  await patchExpenseContentAndEmbedding(userId, expenseId, text, embedding);
};
