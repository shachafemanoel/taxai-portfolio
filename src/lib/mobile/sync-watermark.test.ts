import test from 'node:test';
import assert from 'node:assert/strict';
import { createServerPullWatermark } from './sync';

test('server pull watermark is generated from backend time', () => {
  const serverNow = new Date('2026-07-08T10:11:12.345Z');

  assert.equal(createServerPullWatermark(serverNow), '2026-07-08T10:11:12.345Z');
});
