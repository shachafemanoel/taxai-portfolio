import { getFirebaseGenerativeModel } from './firebase-ai-client';
import type { Part } from '@google/generative-ai';
import { getGemmaModelId } from '@/lib/env/server-app-hosting-env';


/**
 * Gemma client — Firebase AI Logic wrapper.
 *
 * Routes to Gemma via Firebase AI Logic (GoogleAI backend).
 * Model names strip the 'googleai/' prefix used by Genkit.
 */

export type GemmaInlinePart = { mimeType: string; data: string };

export interface GemmaResponse {
  text: string;
  metadata?: any;
}

const DEFAULT_MODEL = getGemmaModelId();

export function getGemmaMaxNewTokens(): number {
  const parsed = Number.parseInt(process.env.GEMMA_MAX_NEW_TOKENS || '700', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 700;
}

function parseJsonObject(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```json\s*([\s\S]*?)\s*```/i);
  const candidate = fenced?.[1] || trimmed;
  const objectMatch = candidate.match(/\{[\s\S]*\}/);
  if (!objectMatch) {
    throw new Error('Gemma did not return JSON');
  }
  return JSON.parse(objectMatch[0]) as Record<string, unknown>;
}

/**
 * Gemma JSON generation via Firebase AI Logic.
 *
 * Accepts optional inline media parts (images/PDFs) for multimodal extraction.
 */
export async function generateJsonFromGemma(params: {
  systemText?: string;
  userText: string;
  inlineParts?: GemmaInlinePart[];
  model?: string;
  maxTokens?: number;
}): Promise<Record<string, unknown>> {
  const modelId = params.model
    ? params.model.replace(/^googleai\//, '')
    : getGemmaModelId();

  const parts: Part[] = [];

  for (const part of params.inlineParts ?? []) {
    if (part.data && part.mimeType) {
      parts.push({ inlineData: { mimeType: part.mimeType, data: part.data } });
    }
  }
  parts.push({ text: params.userText });

  const model = getFirebaseGenerativeModel(modelId);
  const result = await model.generateContent({
    contents: [{ role: 'user', parts }],
    ...(params.systemText ? { systemInstruction: params.systemText } : {}),
    generationConfig: {
      responseMimeType: 'application/json',
      maxOutputTokens: params.maxTokens || getGemmaMaxNewTokens(),
      temperature: 0.1,
    },
  });

  return parseJsonObject(result.response.text() ?? '');
}
