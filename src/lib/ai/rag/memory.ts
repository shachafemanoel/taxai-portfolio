/**
 * RAG Conversation Memory
 *
 * Firestore-backed session store for multi-turn chat.
 * Schema: users/{userId}/chatSessions/{sessionId}/messages/{messageId}
 *
 * - createSession(userId) → sessionId
 * - saveMessage(userId, sessionId, role, content)
 * - loadHistory(userId, sessionId, maxTurns) → MessageTurn[]
 * - listSessionIds(userId, limit)
 */

import { requireFirestore } from '@/lib/firebase/admin';
import { FieldValue } from 'firebase-admin/firestore';

export type MessageRole = 'user' | 'assistant' | 'system';

export interface MessageTurn {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: Date;
}

export interface ChatSession {
  sessionId: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  messageCount: number;
  /** Optional label shown in session history UI */
  label?: string;
}

function toDate(v: unknown): Date {
  if (v instanceof Date) return v;
  if (v && typeof v === 'object' && typeof (v as { toDate?: () => Date }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate();
  }
  return new Date(String(v));
}

// ── Session management ────────────────────────────────────────────────────────

/**
 * Create a new chat session for a user.
 * Returns the new sessionId.
 */
export async function createSession(
  userId: string,
  label?: string,
): Promise<string> {
  const db = requireFirestore();
  const now = new Date();
  const ref = db.collection('users').doc(userId).collection('chatSessions').doc();
  await ref.set({
    sessionId: ref.id,
    userId,
    createdAt: now,
    updatedAt: now,
    messageCount: 0,
    label: label ?? null,
  });
  return ref.id;
}

/**
 * List recent session IDs for a user (for session picker UI).
 */
export async function listSessionIds(
  userId: string,
  limit: number = 10,
): Promise<ChatSession[]> {
  const db = requireFirestore();
  const snap = await db
    .collection('users')
    .doc(userId)
    .collection('chatSessions')
    .orderBy('updatedAt', 'desc')
    .limit(limit)
    .get();

  return snap.docs.map((d) => {
    const data = d.data();
    return {
      sessionId: d.id,
      userId,
      createdAt: toDate(data.createdAt),
      updatedAt: toDate(data.updatedAt),
      messageCount: Number(data.messageCount ?? 0),
      label: data.label ?? undefined,
    };
  });
}

// ── Message persistence ───────────────────────────────────────────────────────

/**
 * Persist one message turn to a session.
 * Increments messageCount on the parent session doc.
 */
export async function saveMessage(
  userId: string,
  sessionId: string,
  role: MessageRole,
  content: string,
): Promise<string> {
  const db = requireFirestore();
  const now = new Date();
  const sessionRef = db
    .collection('users')
    .doc(userId)
    .collection('chatSessions')
    .doc(sessionId);

  const msgRef = sessionRef.collection('messages').doc();
  await Promise.all([
    msgRef.set({ id: msgRef.id, role, content, timestamp: now }),
    sessionRef.set(
      { updatedAt: now, messageCount: FieldValue.increment(1) },
      { merge: true },
    ),
  ]);
  return msgRef.id;
}

/**
 * Load the last N turns of a session for the context window.
 * Returns turns in chronological order (oldest first).
 */
export async function loadHistory(
  userId: string,
  sessionId: string,
  maxTurns: number = 10,
): Promise<MessageTurn[]> {
  const db = requireFirestore();
  const snap = await db
    .collection('users')
    .doc(userId)
    .collection('chatSessions')
    .doc(sessionId)
    .collection('messages')
    .orderBy('timestamp', 'desc')
    .limit(maxTurns)
    .get();

  // Reverse → chronological (oldest first)
  return snap.docs
    .reverse()
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        role: data.role as MessageRole,
        content: String(data.content ?? ''),
        timestamp: toDate(data.timestamp),
      };
    });
}

/**
 * Get or create a session.
 * If sessionId provided and exists, returns it. Otherwise creates a new one.
 */
export async function getOrCreateSession(
  userId: string,
  sessionId?: string,
  label?: string,
): Promise<string> {
  if (!sessionId) {
    return createSession(userId, label);
  }

  // Verify it exists
  const db = requireFirestore();
  const snap = await db
    .collection('users')
    .doc(userId)
    .collection('chatSessions')
    .doc(sessionId)
    .get();

  if (!snap.exists) {
    return createSession(userId, label);
  }

  return sessionId;
}
