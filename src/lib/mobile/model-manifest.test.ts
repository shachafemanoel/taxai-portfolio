import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMobileModelManifest } from './model-manifest';

test('buildMobileModelManifest exposes hybrid AI fallback contract', () => {
  const manifest = buildMobileModelManifest(new Date('2026-05-07T00:00:00.000Z'));

  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.generatedAt, '2026-05-07T00:00:00.000Z');
  assert.equal(manifest.backend.aiProvider, 'genkit-googleai');
  assert.ok(manifest.backend.capabilities.includes('israeli_vat_validation'));
  assert.equal(manifest.fallbackPolicy.mode, 'hybrid');
  assert.equal(manifest.fallbackPolicy.serverFallbackEndpoint, '/api/mobile/fallback/process-document');
  assert.equal(manifest.fallbackPolicy.userApprovalRequired, true);
  assert.ok(manifest.fallbackPolicy.missingFields.includes('totalAmount'));
  assert.ok(manifest.localModels.some((model) => model.runtime === 'mediapipe'));
});
