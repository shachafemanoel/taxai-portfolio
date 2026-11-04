/**
 * RAG Context Assembler
 *
 * Fuses multiple context sources into a single enriched context string
 * for LLM injection:
 *
 *  1. Semantic context  — retrieved chunks from the vector retriever
 *  2. Structured context — period-specific aggregates from Firestore queries
 *  3. Conversation memory — last N turns from the session store
 *  4. Business context  — user settings: business description, reporting window
 *
 * Each section is clearly labeled so the LLM can distinguish between
 * historical retrieval and deterministic structured data.
 */

import type { RetrievedChunk } from './retriever';
import { formatChunksAsContext } from './retriever';
import type { MessageTurn } from './memory';
import { RAG_CONTEXT_PREAMBLE } from '../prompts/system-prompts';
import { getAccountantReportData } from '@/lib/reports/generator';
import type { ExpectedDocumentRule, MissingDocumentAlert } from '@/lib/expected-documents';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AssembledContext {
  /** Full context string to inject into the LLM prompt */
  contextText: string;
  /** Structured breakdown for debugging/tracing */
  sources: {
    semanticChunkCount: number;
    hasStructuredData: boolean;
    hasMemory: boolean;
    hasBusinessContext: boolean;
  };
}

export interface AssemblerOptions {
  /** Maximum tokens allocated to semantic chunks (rough char count / 4) */
  maxSemanticChars?: number;
  /** Maximum tokens allocated to conversation history */
  maxHistoryChars?: number;
  /** Whether to include business context (default: true) */
  includeBusinessContext?: boolean;
}

// ── Assembler ─────────────────────────────────────────────────────────────────

/**
 * Format conversation history for LLM context injection.
 * Oldest turn first, alternating User/Assistant labels.
 */
function formatHistory(turns: MessageTurn[], maxChars: number): string {
  if (turns.length === 0) return '';
  let out = '## היסטוריית שיחה\n';
  let charCount = out.length;
  for (const turn of turns) {
    const roleLabel = turn.role === 'user' ? '👤 משתמש' : '🤖 עוזר';
    const line = `${roleLabel}: ${turn.content}\n`;
    if (charCount + line.length > maxChars) break;
    out += line;
    charCount += line.length;
  }
  return out.trim();
}

/**
 * Assemble all context sources into a single enriched context string.
 */
export async function assembleContext(
  userId: string,
  chunks: RetrievedChunk[],
  history: MessageTurn[],
  options: AssemblerOptions = {},
): Promise<AssembledContext> {
  const {
    maxSemanticChars = 4000,
    maxHistoryChars = 2000,
    includeBusinessContext = true,
  } = options;

  const sections: string[] = [];
  let hasStructuredData = false;
  let hasBusinessContext = false;
  let hasMemory = false;

  // ── 1. Semantic context (retrieved chunks) ───────────────────────────────────
  if (chunks.length > 0) {
    sections.push(RAG_CONTEXT_PREAMBLE);
    const formatted = formatChunksAsContext(chunks);
    const truncated = formatted.slice(0, maxSemanticChars);
    sections.push(`## מסמכים רלוונטיים שנמצאו\n${truncated}`);
  }

  // ── 2. Structured business context ───────────────────────────────────────────
  if (includeBusinessContext) {
    try {
      const data = await getAccountantReportData(userId);
      const parts: string[] = [];

      parts.push(`תקופת דיווח נוכחית: ${data.reportingWindowMeta.label}`);

      if (data.businessDescription) {
        parts.push(`תיאור עסק: ${data.businessDescription}`);
      }

      if (data.activeExpectedDocumentRules.length > 0) {
        const rulesSummary = data.activeExpectedDocumentRules
          .slice(0, 5)
          .map((r: ExpectedDocumentRule) => `  • ${r.label} (${r.cadence}, ${r.side})`)
          .join('\n');
        parts.push(`כללי מסמכים צפויים:\n${rulesSummary}`);
      }

      if (data.missingDocumentAlerts.length > 0) {
        const alertsSummary = data.missingDocumentAlerts
          .slice(0, 5)
          .map((a: MissingDocumentAlert) => `  ⚠️ ${a.message}`)
          .join('\n');
        parts.push(`התראות מסמכים חסרים:\n${alertsSummary}`);
      }

      if (parts.length > 0) {
        sections.push(`## הקשר עסקי\n${parts.join('\n')}`);
        hasStructuredData = true;
        hasBusinessContext = true;
      }
    } catch {
      // Non-fatal — chat still works without business context
    }
  }

  // ── 3. Conversation memory ────────────────────────────────────────────────────
  if (history.length > 0) {
    const historyText = formatHistory(history, maxHistoryChars);
    if (historyText) {
      sections.push(historyText);
      hasMemory = true;
    }
  }

  const contextText = sections.join('\n\n');

  return {
    contextText,
    sources: {
      semanticChunkCount: chunks.length,
      hasStructuredData,
      hasMemory,
      hasBusinessContext,
    },
  };
}
