import { genkit, type Genkit } from 'genkit';
import { googleAI } from '@genkit-ai/googleai';
import {
  getGeminiApiKey,
  getGeminiFlashModelId,
  getGeminiProModelId,
} from '@/lib/env/server-app-hosting-env';

/**
 * Validates a model ID and throws if it is a deprecated generation.
 * The firebase-ai-logic skill explicitly forbids gemini-1.5-flash.
 */
function validateModelId(id: string, label: string): void {
  if (/gemini[-_]1[._-]5[-_]flash/i.test(id)) {
    throw new Error(
      `[genkit] Deprecated model detected for ${label}: "${id}". ` +
      'Use gemini-2.x-flash or gemini-flash-latest. ' +
      'Update GEMINI_FLASH_MODEL_ID in your environment.',
    );
  }
}

/**
 * Normalized model IDs for Genkit (prefixed with googleai/).
 */
function toGenkitModelId(id: string): any {
  validateModelId(id, 'GEMINI_FLASH_MODEL_ID / GEMINI_PRO_MODEL_ID');
  return id.startsWith('googleai/') ? id : `googleai/${id}`;
}

/**
 * Canonical model constants — environment-driven.
 * All flows must import GEMINI_FLASH / GEMINI_PRO from here.
 */
export const GEMINI_FLASH = toGenkitModelId(getGeminiFlashModelId());
export const GEMINI_PRO = toGenkitModelId(getGeminiProModelId());


/**
 * Lazy-initialized Genkit AI instance using Google AI plugin.
 */
let _ai: Genkit | null = null;

function getAiInstance(): Genkit {
  if (_ai) return _ai;

  _ai = genkit({
    plugins: [
      googleAI({ apiKey: getGeminiApiKey() }),
    ],
  });

  return _ai;
}

export const ai = new Proxy({} as Genkit, {
  get(_, prop) {
    const instance = getAiInstance();
    const value = (instance as any)[prop];
    if (typeof value === 'function') {
      return value.bind(instance);
    }
    return value;
  },
});
