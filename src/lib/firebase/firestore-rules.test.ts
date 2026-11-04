/**
 * Firestore Security Rules tests — runs against the local Firestore emulator.
 *
 * These rules only govern Firebase client SDK / REST access authenticated
 * with a user ID token. The Admin SDK (used by every backend/mobile API
 * route and cron job) always bypasses Security Rules and is not exercised
 * here — this suite is exclusively about what an authenticated end user's
 * device could do directly against Firestore if it held a client SDK.
 *
 * Run with: npm run test:rules
 * Requires the Firestore emulator (started automatically by the script via
 * `firebase emulators:exec`).
 */
import assert from 'node:assert/strict';
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

const PROJECT_ID = 'demo-vega-rules-test';
const OWNER_UID = 'user-a';
const OTHER_UID = 'user-b';

let testEnv: RulesTestEnvironment;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(path.resolve(__dirname, '../../../firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

after(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

/** Seeds a document bypassing rules entirely (stands in for Admin SDK writes). */
async function seed(path: string, data: Record<string, unknown>) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc(path).set(data);
  });
}

// ── users/{uid} profile document — unchanged by this pass; owner-scoped ────

test('unauthenticated client cannot read a user profile doc', async () => {
  await seed(`users/${OWNER_UID}`, { name: 'Owner' });
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(db.doc(`users/${OWNER_UID}`).get());
});

test('owner can read and write their own profile doc', async () => {
  const db = testEnv.authenticatedContext(OWNER_UID).firestore();
  await assertSucceeds(db.doc(`users/${OWNER_UID}`).set({ name: 'Owner' }));
  await seed(`users/${OWNER_UID}`, { name: 'Owner' });
  await assertSucceeds(db.doc(`users/${OWNER_UID}`).get());
});

test('a different authenticated user cannot read or write another user profile doc', async () => {
  await seed(`users/${OWNER_UID}`, { name: 'Owner' });
  const db = testEnv.authenticatedContext(OTHER_UID).firestore();
  await assertFails(db.doc(`users/${OWNER_UID}`).get());
  await assertFails(db.doc(`users/${OWNER_UID}`).set({ name: 'Hijacked' }));
});

// ── Accounting subcollections — deny-all for every client SDK actor ───────

const ACCOUNTING_DOC_PATHS = [
  `users/${OWNER_UID}/invoices/inv-1`,
  `users/${OWNER_UID}/expenses/exp-1`,
  `users/${OWNER_UID}/scanJobs/job-1`,
  `users/${OWNER_UID}/taxSessions/session-1`,
  `users/${OWNER_UID}/bankTransactions/tx-1`,
  `users/${OWNER_UID}/automationRuns/run-1`,
  `users/${OWNER_UID}/meta/vatDeductionConfig`,
  // Deeply nested subcollection (e.g. chat messages) — {document=**} must
  // cover arbitrary depth, not just direct children.
  `users/${OWNER_UID}/chatSessions/chat-1/messages/msg-1`,
];

for (const docPath of ACCOUNTING_DOC_PATHS) {
  test(`owner cannot create ${docPath} via client SDK`, async () => {
    const db = testEnv.authenticatedContext(OWNER_UID).firestore();
    await assertFails(db.doc(docPath).set({ userId: OWNER_UID, totalAmount: 100 }));
  });

  test(`owner cannot read ${docPath} via client SDK`, async () => {
    await seed(docPath, { userId: OWNER_UID, totalAmount: 100 });
    const db = testEnv.authenticatedContext(OWNER_UID).firestore();
    await assertFails(db.doc(docPath).get());
  });

  test(`owner cannot update ${docPath} via client SDK`, async () => {
    await seed(docPath, { userId: OWNER_UID, totalAmount: 100, isDeleted: false });
    const db = testEnv.authenticatedContext(OWNER_UID).firestore();
    await assertFails(db.doc(docPath).update({ isDeleted: true }));
  });

  test(`owner cannot hard-delete ${docPath} via client SDK`, async () => {
    await seed(docPath, { userId: OWNER_UID, totalAmount: 100 });
    const db = testEnv.authenticatedContext(OWNER_UID).firestore();
    await assertFails(db.doc(docPath).delete());
  });

  test(`a different authenticated user cannot access ${docPath}`, async () => {
    await seed(docPath, { userId: OWNER_UID, totalAmount: 100 });
    const db = testEnv.authenticatedContext(OTHER_UID).firestore();
    await assertFails(db.doc(docPath).get());
    await assertFails(db.doc(docPath).set({ userId: OTHER_UID }));
  });

  test(`unauthenticated client cannot access ${docPath}`, async () => {
    await seed(docPath, { userId: OWNER_UID, totalAmount: 100 });
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(db.doc(docPath).get());
    await assertFails(db.doc(docPath).set({ userId: OWNER_UID }));
  });
}

// ── Specific dangerous-mutation regressions named in the audit ────────────

test('direct taxSession approval/lock via client SDK is denied', async () => {
  const docPath = `users/${OWNER_UID}/taxSessions/session-1`;
  await seed(docPath, { userId: OWNER_UID, status: 'draft_ready' });
  const db = testEnv.authenticatedContext(OWNER_UID).firestore();
  await assertFails(db.doc(docPath).update({ status: 'locked', approvedAt: new Date() }));
});

test('direct VAT deduction config rewrite via client SDK is denied', async () => {
  const docPath = `users/${OWNER_UID}/meta/vatDeductionConfig`;
  await seed(docPath, { vehicle: 0 });
  const db = testEnv.authenticatedContext(OWNER_UID).firestore();
  await assertFails(db.doc(docPath).update({ vehicle: 1 }));
});

test('clearing a duplicate/needsReview flag directly via client SDK is denied', async () => {
  const docPath = `users/${OWNER_UID}/invoices/inv-1`;
  await seed(docPath, { userId: OWNER_UID, needsReview: true, reviewReasons: ['duplicate_invoice_number'] });
  const db = testEnv.authenticatedContext(OWNER_UID).firestore();
  await assertFails(db.doc(docPath).update({ needsReview: false, reviewReasons: [] }));
});

// ── Unrelated collections untouched by this change (regression guard) ─────

test('reportShares stays deny-all for every actor', async () => {
  await seed('reportShares/tok-1', { userId: OWNER_UID });
  const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
  const anonDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(ownerDb.doc('reportShares/tok-1').get());
  await assertFails(anonDb.doc('reportShares/tok-1').get());
});

test('the top-level catch-all remains deny-all', async () => {
  await seed('someOtherTopLevelCollection/doc-1', { anything: true });
  const db = testEnv.authenticatedContext(OWNER_UID).firestore();
  await assertFails(db.doc('someOtherTopLevelCollection/doc-1').get());
});
