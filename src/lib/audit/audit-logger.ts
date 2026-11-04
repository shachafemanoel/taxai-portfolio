import type { TaxContext } from '@/lib/gateway/tax-context';
import { db } from '@/lib/firebase/shared';

export type AuditActorType = 'user' | 'system' | 'ai_worker';

export type AuditEventRecord = {
  id: string;
  actorType: AuditActorType;
  actorId: string | null;
  taxSessionId: string | null;
  action: string;
  entityType: string;
  entityId?: string;
  oldValue?: unknown;
  newValue?: unknown;
  confidence?: number;
  source?: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
};

export async function logAuditEvent(params: {
  taxContext?: TaxContext;
  taxSessionId?: string | null;
  userId?: string | null;
  agentRunId?: string | null;
  toolRunId?: string | null;
  eventType: string;
  entityType?: string;
  entityId?: string;
  oldValue?: unknown;
  newValue?: unknown;
  confidence?: number;
  source?: string;
  metadata?: Record<string, unknown>;
  actorType?: AuditActorType;
}) {
  const resolvedTaxSessionId = params.taxSessionId ?? params.taxContext?.taxSessionId ?? null;
  const resolvedUserId = params.userId ?? params.taxContext?.userId ?? null;
  
  // existing console log
  console.log('[audit]', params.eventType, { taxSessionId: resolvedTaxSessionId, userId: resolvedUserId, agentRunId: params.agentRunId ?? null, toolRunId: params.toolRunId ?? null, metadata: params.metadata ?? null });

  // Immutable Firestore Append
  const firestore = db();
  if (!firestore) return;

  try {
    const collectionRef = firestore.collection('audit_events');
    const docRef = collectionRef.doc();
    
    const event: AuditEventRecord = {
      id: docRef.id,
      actorType: params.actorType || (params.agentRunId ? 'ai_worker' : resolvedUserId ? 'user' : 'system'),
      actorId: resolvedUserId,
      taxSessionId: resolvedTaxSessionId,
      action: params.eventType,
      entityType: params.entityType || 'unknown',
      entityId: params.entityId,
      oldValue: params.oldValue ? JSON.parse(JSON.stringify(params.oldValue)) : null,
      newValue: params.newValue ? JSON.parse(JSON.stringify(params.newValue)) : null,
      confidence: params.confidence,
      source: params.source,
      metadata: params.metadata,
      createdAt: new Date().toISOString(),
    };

    await docRef.set(event);
  } catch (error) {
    console.error('AuditLogger: Failed to write audit event to Firestore.', error);
  }
}

