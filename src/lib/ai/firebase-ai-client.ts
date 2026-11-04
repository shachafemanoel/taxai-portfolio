/**
 * Firebase AI Logic — server-side adapter
 *
 * This module wraps @google/generative-ai, which calls the same Gemini Developer
 * API endpoint that the Firebase AI Logic client SDK uses. It is the correct
 * pattern for server-side (Node.js / Next.js API route) usage where Firebase
 * Client SDK HTTP Referrer restrictions do not apply.
 *
 * Architecture note:
 * - Server-side AI inference: Genkit (`src/lib/ai/genkit.ts`) is the primary
 *   engine for flows, RAG, structured output, and tracing.
 * - This adapter is used for lightweight, non-flow generation paths where
 *   Genkit overhead is unnecessary (e.g. inline document analysis helpers).
 * - The model is always resolved from the GEMINI_FLASH_MODEL_ID environment
 *   variable. Never hardcode a model name here — use getGeminiFlashModelId().
 * - Always use the latest Gemini Flash generation (2.x+). gemini-1.5-flash is
 *   explicitly deprecated and must NOT be used.
 */
import { GoogleGenerativeAI } from '@google/generative-ai';
import type { GenerativeModel } from '@google/generative-ai';
import { getGeminiApiKey, getGeminiFlashModelId } from '@/lib/env/server-app-hosting-env';

let _genAI: GoogleGenerativeAI | null = null;

function getGoogleAIService(): GoogleGenerativeAI {
  if (_genAI) return _genAI;

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      '[firebase-ai] GEMINI_API_KEY / GOOGLE_AI_API_KEY not found in environment',
    );
  }

  _genAI = new GoogleGenerativeAI(apiKey);
  return _genAI;
}

/**
 * Get a GenerativeModel instance.
 *
 * Model names are resolved from the environment (GEMINI_FLASH_MODEL_ID).
 * The 'googleai/' prefix used by Genkit is stripped automatically so the
 * model name is compatible with @google/generative-ai directly.
 */
export function getFirebaseGenerativeModel(modelName = getGeminiFlashModelId()): GenerativeModel {
  const normalizedName = modelName.replace(/^googleai\//, '');
  return getGoogleAIService().getGenerativeModel({ model: normalizedName });
}
