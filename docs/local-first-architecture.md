# Local-First Architecture

# Local-First Architecture

Planning document for the local-first MVP refactor. **First PR implements boundary only** (feature flags, `TaxPeriodResolver`, docs, tests). No runtime gating, schema changes, or connector routes in PR 1.

## Target responsibility split (future phases)

| Domain | iOS (canonical, future) | Backend (connector only, future) |
|--------|-------------------------|----------------------------------|
| Documents & files | `DocumentEntity` + sandbox paths | — |
| VAT totals | `LocalVATSessionBuilder` / `IsraeliVATEngine` | Deprecated for MVP |
| Gmail import | Local ingest coordinator | `/api/connector/gmail/*` (planned) |
| Google OAuth | Connector client | `/api/connector/google/*` (planned) |
| Server sync | Optional; gated by flags in later PRs | Legacy `/api/v1/sync/*` |

## Feature flags (PR 1 — defaults only)

| Flag | Production default |
|------|-------------------|
| `localFirstMode` | `false` |
| `serverSyncEnabled` | `true` |
| `serverExtractionAssistEnabled` | `false` |
| `connectorDriveExportEnabled` | `false` |
| `serverLegacyAccountingEnabled` | `true` |

## Migration phases (planned)

1. **Boundary + period resolver** (this PR)
2. Local source of truth
3. Local review + VAT dashboard
4. Transactions + matching
5. Accountant package builder
6. Google connector
7. Deprecate backend-first flows (flags only)

## Local-first MVP description

The local-first MVP keeps accounting data in SwiftData and uses server APIs only
for explicitly enabled connector, sync, and legacy flows.

| Area | Local MVP source | Legacy server path |
| --- | --- | --- |
| VAT periods | `TaxPeriodResolver` | VAT session routes |
| VAT totals | `LocalVATSessionBuilder` | `/api/v1/vat/*` |
| Review queue | `LocalReviewQueueBuilder` | `/api/v1/review-queue` |
| Accountant export | `AccountantPackageBuilder` | `/api/v1/exports/*` |
| Firestore sync | `FeatureFlags.serverSyncEnabled` | `/api/v1/sync/*` |

`VEGA-LocalFirst` enables `LOCAL_FIRST_MVP`. Production defaults remain server
compatible.


## Contracts

- Planned connector API: [connector-contract.md](../contracts/connector-contract.md) (stub — not implemented)
- Legacy iOS API: [api-contract.md](../contracts/api-contract.md)
