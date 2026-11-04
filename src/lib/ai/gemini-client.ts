import { getFirebaseGenerativeModel } from './firebase-ai-client';
import { getGeminiFlashModelId } from '@/lib/env/server-app-hosting-env';
import type { Part } from '@google/generative-ai';

/**
 * Gemini client — Firebase AI Logic wrapper.
 *
 * All generation calls go through Firebase AI Logic (firebase/ai).
 * Embeddings are handled separately via Genkit in rag.ts.
 *
 * Model selection: configurable via env vars, defaults to Gemini 2.5 series.
 *
 * Cost optimisation:
 *  - GEMINI_MAX_OUTPUT_TOKENS  caps output tokens (default 1024 for JSON extraction).
 *  - GEMINI_FLASH_MODEL / GEMINI_VISION_MODEL  override the model used.
 */

/** Max output tokens – keeps costs low. Override via env var. */
const MAX_OUTPUT_TOKENS = parseInt(
  process.env.GEMINI_MAX_OUTPUT_TOKENS || '1024',
  10,
);

/** Vision / document JSON extraction. Override via GEMINI_FLASH_MODEL or GEMINI_VISION_MODEL. */
export function getGeminiVisionModel(): string {
  const model = process.env.GEMINI_FLASH_MODEL || process.env.GEMINI_VISION_MODEL;
  return (model?.trim() || getGeminiFlashModelId()).replace(/^googleai\//, '');
}

/** Fallback model after 403/Forbidden on the primary vision model. */
export function getGeminiVisionFallbackModel(): string {
  return (process.env.GEMINI_VISION_FALLBACK_MODEL?.trim() || getGeminiFlashModelId()).replace(/^googleai\//, '');
}

/** Chat route model. Override via GEMINI_FLASH_MODEL or GEMINI_CHAT_MODEL. */
export function getGeminiChatModel(): string {
  const model = process.env.GEMINI_FLASH_MODEL || process.env.GEMINI_CHAT_MODEL;
  return (model?.trim() || getGeminiFlashModelId()).replace(/^googleai\//, '');
}

export type GeminiInlinePart = { mimeType: string; data: string };

function isLikelyAccessDenied(err: unknown): boolean {
  const parts: string[] = [];
  let e: unknown = err;
  for (let i = 0; i < 4 && e; i++) {
    if (e instanceof Error) {
      parts.push(e.message);
      e = (e as Error & { cause?: unknown }).cause;
    } else {
      parts.push(String(e));
      break;
    }
  }
  const msg = parts.join(' ');
  return /\b403\b/.test(msg) || /\bForbidden\b/i.test(msg);
}

async function runGeminiJsonGeneration(
  modelName: string,
  params: {
    systemText?: string;
    userText: string;
    inlineParts?: GeminiInlinePart[];
    responseSchema?: object;
    /** Per-call override for max output tokens. Falls back to GEMINI_MAX_OUTPUT_TOKENS env var. */
    maxOutputTokens?: number;
  },
): Promise<Record<string, unknown>> {
  const parts: Part[] = [];
  for (const part of params.inlineParts ?? []) {
    if (part.data && part.mimeType) {
      parts.push({ inlineData: { mimeType: part.mimeType, data: part.data } });
    }
  }
  parts.push({ text: params.userText });

  const model = getFirebaseGenerativeModel(modelName);
  const result = await model.generateContent({
    contents: [{ role: 'user', parts }],
    ...(params.systemText ? { systemInstruction: params.systemText } : {}),
    generationConfig: {
      responseMimeType: 'application/json',
      // Cost optimisation: cap output tokens to avoid runaway bills.
      maxOutputTokens: params.maxOutputTokens ?? MAX_OUTPUT_TOKENS,
      // eslint-disable-next-line
      ...(params.responseSchema ? { responseSchema: params.responseSchema as any } : {}),
    },
  });

  const text = result.response.text().trim();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('Model did not return valid JSON');
    return JSON.parse(match[0]) as Record<string, unknown>;
  }
}

/**
 * Multimodal `generateContent` with JSON output via Firebase AI Logic.
 *
 * PDFs/images: pass `{ mimeType, data: base64 }` in `inlineParts`.
 * On 403 Forbidden, retries once with the fallback model.
 */
export async function generateJsonFromMultimodal(params: {
  systemText?: string;
  userText: string;
  inlineParts?: GeminiInlinePart[];
  model?: string;
  /** Optional JSON Schema to constrain the model's structured output. */
  responseSchema?: object;
  /** Override max output tokens for this specific call. */
  maxOutputTokens?: number;
}): Promise<Record<string, unknown>> {
  const primary = params.model
    ? params.model.replace(/^googleai\//, '')
    : getGeminiVisionModel();
  const fallback = getGeminiVisionFallbackModel();
  const { model: _m, ...rest } = params;
  try {
    return await runGeminiJsonGeneration(primary, rest);
  } catch (err) {
    if (primary !== fallback && isLikelyAccessDenied(err)) {
      console.warn(
        `[gemini-client] model "${primary}" failed (access?). Retrying with "${fallback}".`,
      );
      return runGeminiJsonGeneration(fallback, rest);
    }
    throw err;
  }
}

// Re-export getGeminiApiKey for the few callers that still use it as a guard
export { getGeminiApiKey } from '@/lib/env/server-app-hosting-env';
