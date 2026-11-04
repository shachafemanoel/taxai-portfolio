import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isAuthEmulatorFallbackAllowed,
  isFirebaseLocalAuthBypassEnabled,
} from './server-app-hosting-env';

type EnvPatch = Record<string, string | undefined>;

function withEnv(patch: EnvPatch, fn: () => void) {
  const saved: EnvPatch = {};
  for (const key of Object.keys(patch)) {
    saved[key] = process.env[key];
    if (patch[key] === undefined) delete process.env[key];
    else process.env[key] = patch[key];
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(saved)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test('local auth bypass NEVER activates in production, even when the flag is set', () => {
  withEnv({ NODE_ENV: 'production', FIREBASE_LOCAL_AUTH_BYPASS: 'true' }, () => {
    assert.equal(isFirebaseLocalAuthBypassEnabled(), false);
  });
});

test('local auth bypass works in non-production only with the explicit flag', () => {
  withEnv({ NODE_ENV: 'development', FIREBASE_LOCAL_AUTH_BYPASS: 'true' }, () => {
    assert.equal(isFirebaseLocalAuthBypassEnabled(), true);
  });
  withEnv({ NODE_ENV: 'development', FIREBASE_LOCAL_AUTH_BYPASS: undefined }, () => {
    assert.equal(isFirebaseLocalAuthBypassEnabled(), false);
  });
});

test('emulator stale-token fallback NEVER activates in production', () => {
  withEnv({ NODE_ENV: 'production', FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' }, () => {
    assert.equal(isAuthEmulatorFallbackAllowed(), false);
  });
});

test('emulator stale-token fallback requires the emulator host outside production', () => {
  withEnv({ NODE_ENV: 'test', FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' }, () => {
    assert.equal(isAuthEmulatorFallbackAllowed(), true);
  });
  withEnv({ NODE_ENV: 'test', FIREBASE_AUTH_EMULATOR_HOST: undefined }, () => {
    assert.equal(isAuthEmulatorFallbackAllowed(), false);
  });
});
