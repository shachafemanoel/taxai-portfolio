# System Design

## System Topology

```text
iOS app
  -> Firebase Auth
  -> Next.js API
     -> Firestore (Admin SDK)
     -> Firebase Storage
     -> Genkit / Gemini
```

## Authentication Flow

The iOS app signs in with Firebase and sends a Firebase ID token as a Bearer token. Web clients use cookies. API routes resolve identity through the auth layer, enter `withTaxContext`, and extract `userId` plus session/business context before calling application services.

## Document Processing Pipeline

```text
Upload
  -> ScanJob
  -> scan-orchestrator
  -> AI extraction: Router -> Worker -> Critic
  -> Persistence
  -> Webhook / push
```

The upload route creates or resumes a `ScanJob`, stores the file, and delegates state transitions to `scan-orchestrator`. Persistence must attach records to the correct user and `TaxSession`.

## Mobile Sync Architecture

```text
SyncEngine actor
  -> /api/mobile/sync/pull + /api/mobile/sync/push
  -> ConflictResolver
  -> SwiftData
```

The iOS `SyncEngine` is actor-isolated. It pulls canonical server state, pushes local changes, resolves conflicts, and writes accepted data into SwiftData. Backend tombstones win over stale local records.

## Session Model

`TaxSession` scopes all data: documents, VAT periods, reports, review items, and agent work. Session-scoped routes must assert access before reading or mutating records.

## Data Source Abstraction

Firestore is the only data source (Prisma/PostgreSQL was removed). Application services use the `src/lib/firebase/app-data.ts` data layer, and Firestore security rules deny client-SDK access to accounting data, so only the server writes it.

## Deployment

- Web/server: Firebase App Hosting from the Next.js root.
- iOS: TestFlight and App Store.
- Storage: Firebase Storage.
- AI: Genkit/Gemini.

## Architectural Invariants

- Firebase Auth is shared by web and iOS.
- `TaxSession` scopes documents, VAT reports, and session-aware agents.
- API responses consumed by iOS are snake_case and Codable-compatible.
- API endpoint changes update `contracts/api-contract.md` and matching Swift DTOs.
- Backend tombstones win during mobile sync.
- SwiftUI uses `@Observable` and actors, not Combine.
- SwiftData migrations are versioned.
- Hebrew RTL support is mandatory.
