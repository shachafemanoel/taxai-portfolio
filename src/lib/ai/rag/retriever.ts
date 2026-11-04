/**
 * RAG Retriever
 *
 * Semantic retrieval of financial documents using Gemini embeddings
 * + Firestore native KNN vector search.
 *
 * Pipeline:
 *  1. Generate query embedding (RETRIEVAL_QUERY task type)
 *  2. Firestore findNearest() → top-K candidates
 *  3. Re-rank by computing relevance scores (filters noise)
 *  4. Return top-N with metadata
 */

import { generateQueryEmbedding, findSimilarDocuments, findSimilarInvoices } from '../rag';
import type { SimilarDocumentMatch, SimilarInvoiceMatch } from '../rag';

export interface RetrievedChunk {
  id: string;
  table: 'invoice' | 'expense';
  senderName: string;
  totalAmount: number;
  date: Date;
  snippet: string | null;
  /** Raw cosine similarity from KNN (0–1) */
  similarity: number;
  /** Re-ranked relevance score (0–1) */
  relevance: number;
  /** Whether this chunk was classified as income */
  isIncome: boolean;
}

export interface RetrieverOptions {
  /** Max candidates from KNN (default: 20) */
  topK?: number;
  /** Max results after re-ranking (default: 5) */
  topN?: number;
  /** Minimum similarity threshold (default: 0.5) */
  minSimilarity?: number;
  /** Whether to include both invoices and expenses, or only invoices */
  scope?: 'all' | 'invoices_only' | 'expenses_only';
}

/**
 * Re-rank retrieved chunks using a deterministic scoring function.
 * Combines similarity + recency + amount signals.
 * (A lighter approach than calling a reranker model on every query.)
 */
function reRankChunks(
  chunks: Array<SimilarDocumentMatch | (SimilarInvoiceMatch & { table: 'invoice'; classificationConfidence?: number })>,
  minSimilarity: number,
): RetrievedChunk[] {
  const now = Date.now();

  return chunks
    .filter((c) => c.similarity >= minSimilarity)
    .map((c) => {
      // Recency boost: documents from the last 90 days get a small boost
      const ageMs = now - (c.date instanceof Date ? c.date.getTime() : new Date(c.date).getTime());
      const ageDays = ageMs / (1000 * 60 * 60 * 24);
      const recencyBoost = Math.max(0, 1 - ageDays / 365) * 0.1; // up to 0.1 bonus

      // Amount signal: presence of a non-zero amount is a good signal
      const amountSignal = c.totalAmount > 0 ? 0.05 : 0;

      const relevance = Math.min(1, c.similarity + recencyBoost + amountSignal);

      const table = 'table' in c ? c.table : 'invoice';
      const confScore = 'classificationConfidence' in c ? (c.classificationConfidence ?? 0.5) : 0.5;
      const isIncome = table === 'invoice' ? confScore >= 0.5 : false;

      return {
        id: c.id,
        table,
        senderName: c.senderName,
        totalAmount: c.totalAmount,
        date: c.date instanceof Date ? c.date : new Date(c.date),
        snippet: c.snippet,
        similarity: c.similarity,
        relevance,
        isIncome,
      } as RetrievedChunk;
    })
    .sort((a, b) => b.relevance - a.relevance);
}

/**
 * Main semantic retriever.
 * Returns ranked chunks most relevant to the query.
 */
export async function retrieve(
  query: string,
  userId: string,
  options: RetrieverOptions = {},
): Promise<RetrievedChunk[]> {
  const {
    topK = 20,
    topN = 5,
    minSimilarity = 0.45,
    scope = 'all',
  } = options;

  // Gracefully return empty if no query
  if (!query?.trim()) return [];

  try {
    const queryEmbedding = await generateQueryEmbedding(query);

    let candidates: Array<SimilarDocumentMatch | (SimilarInvoiceMatch & { table: 'invoice'; classificationConfidence?: number })> = [];

    if (scope === 'invoices_only') {
      const invoices = await findSimilarInvoices(queryEmbedding, userId, topK);
      candidates = invoices.map((inv) => ({ ...inv, table: 'invoice' as const }));
    } else if (scope === 'expenses_only') {
      const docs = await findSimilarDocuments(queryEmbedding, userId, topK);
      candidates = docs.filter((d) => d.table === 'expense');
    } else {
      candidates = await findSimilarDocuments(queryEmbedding, userId, topK);
    }

    const ranked = reRankChunks(candidates, minSimilarity);
    return ranked.slice(0, topN);
  } catch (err) {
    // Non-fatal: chat still works without RAG
    console.warn('[RAG retriever] failed gracefully:', (err as Error).message);
    return [];
  }
}

/**
 * Format retrieved chunks as a numbered context block for the LLM prompt.
 */
export function formatChunksAsContext(chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) return '';

  return chunks
    .map((c, i) => {
      const dateStr = c.date.toLocaleDateString('he-IL', { year: 'numeric', month: '2-digit', day: '2-digit' });
      const amountStr = c.totalAmount > 0 ? `₪${c.totalAmount.toLocaleString('he-IL')}` : 'סכום לא ידוע';
      const typeStr = c.table === 'invoice' ? 'הכנסה' : 'הוצאה';
      const snippetStr = c.snippet ? `\n   תוכן: ${c.snippet.slice(0, 200)}` : '';
      return `${i + 1}. [${typeStr}] ${c.senderName} — ${amountStr} (${dateStr})${snippetStr}`;
    })
    .join('\n');
}
