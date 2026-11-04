import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGeminiChatModel,
  getGeminiVisionFallbackModel,
  getGeminiVisionModel,
} from './gemini-client';

test('getGeminiVisionModel returns a non-empty model id', () => {
  const m = getGeminiVisionModel();
  assert.equal(typeof m, 'string');
  assert.ok(m.length > 0);
});

test('Gemini defaults avoid legacy fallback models', () => {
  assert.equal(getGeminiVisionModel(), 'gemini-2.5-flash');
  assert.equal(getGeminiVisionFallbackModel(), 'gemini-2.5-flash');
  assert.equal(getGeminiChatModel(), 'gemini-2.5-flash');
});
