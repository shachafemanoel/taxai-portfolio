import test from 'node:test';
import assert from 'node:assert/strict';
import { isDestructiveScanJobAction } from './review-action-types';

test('scan job delete and rejection actions are destructive', () => {
  assert.equal(isDestructiveScanJobAction('delete'), true);
  assert.equal(isDestructiveScanJobAction('reject'), true);
  assert.equal(isDestructiveScanJobAction('soft_delete'), true);
  assert.equal(isDestructiveScanJobAction('mark_not_tax_relevant'), true);
  assert.equal(isDestructiveScanJobAction('mark_duplicate'), true);

  assert.equal(isDestructiveScanJobAction('approve'), false);
  assert.equal(isDestructiveScanJobAction('update_fields'), false);
});
