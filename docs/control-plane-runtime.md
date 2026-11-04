# Control plane runtime (TaxSession / Agents / Queue)

## Why this exists

The app is moving toward an OpenClaw-style control-plane architecture where:

- **Routes are thin** (validate input + resolve context + delegate).
- **Agents orchestrate** domain steps and tool calls.
- **Tools are deterministic** helpers (not hidden prompt chains).
- **TaxSession is the unit of work** across a period/case.
- **AgentRun / ToolRun / AuditEvent** make execution traceable and auditable.
- **Queue-first execution** is the default for long-running work.

## Entities

### TaxSession

`TaxSession` represents a session/case context for accounting/tax work.

- **Ownership**: enforced via `src/lib/session/tax-session-service.ts`.
  Today `businessId` is still compatible with `userId`, but access checks do not rely on that assumption.
- **Lifecycle**: `open -> locked -> closed -> archived`.

### AgentRun / ToolRun

Execution tracking records for orchestration:

- **AgentRun**: one run per agent invocation (`pending -> running -> succeeded/failed`).
- **ToolRun**: one run per tool invocation (`pending -> running -> succeeded/failed`).
- Both accept JSON `input`/`output`, and store `traceId` for correlation.

### AuditEvent

Structured audit trail for lifecycle events:

- `agent.started | agent.succeeded | agent.failed`
- `tool.started | tool.succeeded | tool.failed`
- Additional domain events can be logged via `src/lib/audit/audit-logger.ts`.

## Code map

- **Gateway / request context**
  - `src/lib/gateway/tax-context.ts` (`resolveContext`, `withTaxContext`)
  - `src/lib/gateway/context-repository.ts` (business scope from settings)
- **Session ownership + access**
  - `src/lib/session/tax-session-service.ts`
  - `src/lib/session/session-errors.ts`
- **Runtime lifecycle + audit**
  - `src/agents/types.ts`
  - `src/agents/runtime/agent-runtime.ts`
  - `src/agents/runtime/run-logger.ts`
  - `src/lib/audit/audit-logger.ts`
- **Agents**
  - `src/agents/document-analysis/document-analysis.agent.ts`
  - `src/agents/intake/intake.agent.ts`
  - `src/agents/review/review.agent.ts`
- **Queue**
  - `src/lib/queue/job-types.ts`
  - `src/lib/queue/context-snapshot.ts`
  - `src/lib/queue/queue-config.ts`
  - `src/lib/queue/queue-names.ts`
  - `src/lib/queue/queue-adapter.ts` (BullMQ wiring)
  - `src/lib/queue/automation-queue.ts` (enqueue entrypoint)
- **Workers**
  - `src/workers/process-document.worker.ts`
  - `src/workers/review-session.worker.ts`
  - `src/workers/automation.worker.ts`

## Queue execution model

1. HTTP route resolves `TaxContext` using `withTaxContext`.
2. Route enqueues a typed payload (`QueueJobPayload`) including `TaxContextSnapshot`.
3. BullMQ worker consumes the job and dispatches by job type.
4. Worker hydrates execution context and calls shared agents/services.
5. `run-logger` emits `AgentRun`/`ToolRun` lifecycle transitions and audit events.

### Automation job handlers

`automation` jobs now execute concrete handlers in `src/workers/automation.worker.ts`:

- `scan`: Gmail import + `lastAutoScan` update
- `report`: report generation + email send + `lastReportSent` update
- `categorize`: batch auto-categorization for uncategorized expenses
- `insights`: proactive insights generation

## Environment variables

### Prisma

- `DATABASE_URL`: PostgreSQL connection string.

### Queue (BullMQ / Redis)

- `QUEUE_ENABLED`: `true|false` (defaults to enabled if `REDIS_URL` is set)
- `REDIS_URL`: Redis connection string (e.g. `redis://localhost:6379`)

If queue is disabled or Redis is not configured, the app falls back to an in-memory queue stub (dev-only behavior).

### Migration chain note

Historical migrations were partly ad-hoc. PR #64 adds a base migration and migration-order safety guards so shadow DB replay works more reliably. If your local DB reports drift after pulling these changes, run a local reset:

```bash
npx prisma migrate reset
```

Do this only in development databases.

For a full explanation, shadow DB notes, and **one-shot replay validation** (`npm run db:validate-migrations`), see [migration-reconciliation.md](migration-reconciliation.md).

## Local commands

```bash
npm install
npx prisma generate
npm run typecheck
npm run lint
npm run test:control-plane
```

