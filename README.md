# TaxAI: AI Invoice Processing for Israeli Freelancers

![license](https://img.shields.io/badge/license-MIT-blue) ![Next.js](https://img.shields.io/badge/Next.js-15-black) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6) ![Firebase](https://img.shields.io/badge/Firebase-Firestore-FFCA28) ![AI](https://img.shields.io/badge/AI-Genkit%20%2B%20Gemini-8E75B2) ![iOS](https://img.shields.io/badge/iOS-SwiftUI-F05138)

TaxAI collects invoices from email and uploads, extracts their fields with an LLM, checks the result with deterministic rules, and organizes it into bimonthly VAT reporting. It's built for Israeli freelancers and small businesses, in Hebrew and RTL, with a web app and a native iOS app on one API.

This repository holds the full source: the Next.js web app and API, the AI extraction pipeline, the native iOS app (`VEGA/`) and a Python accounting-agent service. It also includes an interactive demo of the part that makes AI extraction safe to rely on: **the quality gate** ([`src/lib/invoice-processing/extraction-quality-gate.ts`](src/lib/invoice-processing/extraction-quality-gate.ts)).

**Live app:** [shachaf--taxai-1d1b4.us-east4.hosted.app](https://shachaf--taxai-1d1b4.us-east4.hosted.app)

![Demo: an invoice whose totals don't add up is blocked by the quality gate](docs/demo-blocked.jpg)

**Try it:** [open the live demo](https://shachafemanoel.github.io/taxai-portfolio/demo/), or download [`demo/index.html`](demo/index.html) and open it in a browser. Five fictional invoices show when an invoice is auto-approved, sent to review or blocked.

## The problem

A freelancer receives invoices as email attachments, phone photos and PDFs, and has to turn them into an accurate VAT report every two months. An LLM can read a crumpled receipt far better than template-based OCR. But a model that misreads one digit produces a confidently wrong tax number. **The model has to do the reading without being the last word on what gets reported.**

## Architecture

```mermaid
flowchart LR
    Gmail[Gmail attachments] --> Classify[Attachment classifier]
    Upload[Web / iOS upload] --> Job
    Classify --> Job[ScanJob]
    Job --> Orch[Scan orchestrator]
    Orch --> AI["AI extraction<br/>Router → Worker → Critic<br/>(Genkit · Gemini, schema output)"]
    AI --> Norm["Normalization<br/>Israeli layouts · amounts · dates"]
    Norm --> Gate{"Quality gate<br/>(deterministic)"}
    Gate -- pass --> DB[(Firestore)]
    Gate -- issues --> Review[Review queue]
    Gate -- hard block --> Fix[Needs a human fix]
    DB --> VAT[Bimonthly VAT report<br/>accountant export]
```

| | |
|---|---|
| **Clients** | Next.js 15 web app (PWA) and a native iOS app (SwiftUI, SwiftData, Swift 6) |
| **Backend** | 177 API routes · Firestore through the Firebase Admin SDK, with client access locked down by security rules · Firebase Auth shared by web and iOS · deployed on Firebase App Hosting |
| **AI** | Genkit with Gemini for multi-step document extraction with structured output |
| **Quality** | 74 TypeScript test files covering extraction, Israeli financial lines, the quality gate, redaction and the accountant export, plus 29 Swift test files for the iOS app |
| **Built** | March–July 2026, about 420 commits |

## Engineering decisions

| Decision | Why |
|---|---|
| **A deterministic gate after the model** | Schema-shaped output only guarantees the *shape*. The gate checks the *content*: required fields, subtotal + VAT = total, VAT close to the 18% rate, a valid Israeli business ID check digit, a known currency, and image quality signals such as blur, rotation and cropping. |
| **Three outcomes, not pass/fail** | Missing fields go to **review** (a person can fill them in). Arithmetic or VAT inconsistencies are a **hard block** that never auto-approves, because they mean the model read something wrong. A clean invoice is saved without manual work. |
| **Router → Worker → Critic extraction** | The router classifies the document (type, and income or expense) and can reject non-invoices up front. The worker extracts the fields. The critic re-checks the math and rules and can reject the result. Each agent's failure maps to a distinct outcome instead of one generic error. |
| **Israeli-specific normalization** | Hebrew layouts, ₪ amounts and local date formats are normalized before the gate runs, so the checks compare like with like. |
| **One API contract for web and iOS** | Endpoints follow a written contract with matching Swift DTOs. The iOS sync engine is an actor that pulls and pushes changes, and server deletions win over stale local copies. |
| **Redaction before logging** | Tokens, signed URLs and API keys are scrubbed from logs and error messages, because documents and integrations carry credentials. |

## The demo

[`demo/index.html`](demo/index.html) re-implements the quality-gate checks in plain JavaScript and runs them on five invented invoices:

| Example | What it shows |
|---|---|
| Clean invoice | All checks pass, so the invoice is auto-approved |
| Missing date | A missing field lowers confidence and sends the invoice to review |
| Totals don't add up | Inconsistent arithmetic is a hard block |
| Unusual VAT | VAT far from 18% of the subtotal is a hard block |
| Invalid business ID | A failed check digit sends the invoice to review |

The demo is an illustration: its scoring weights are simplified, and it doesn't call a model. All names and numbers are fictional.

## What's in this repo

```
src/app/                  Next.js App Router: pages and 177 API routes
src/lib/invoice-processing/  Scan orchestrator, extraction, normalization, quality gate, redaction
src/agents/               Genkit document-analysis agents (Router → Worker → Critic)
src/lib/vat/              Bimonthly VAT calculation and deduction rules
VEGA/                     SwiftUI iOS app (XcodeGen project) and its tests
services/accounting-agent/  Python FastAPI service for read-only accounting proposals
contracts/                API contract shared by web and iOS
firestore.rules           Security rules: accounting data is server-only
docs/                     Runtime and local-first architecture notes (older notes in docs/archive)
demo/                     Single-file quality-gate demo with fictional invoices
```

[`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) covers the data flows and invariants.

## Run it locally

Requires Node.js 20+ and a Gemini API key for extraction. Firebase runs on local emulators.

```bash
npm ci
cp .env.example .env              # fill in GEMINI_API_KEY; emulator defaults are in the file
npm run dev:firebase              # Auth, Firestore and Storage emulators (separate terminal)
npm run dev                       # http://localhost:3001
```

```bash
npm run typecheck
npm run test:invoice-processing
npm run test:control-plane
```

**iOS:** `cd VEGA && xcodegen generate`, then build the `VEGA` scheme in Xcode or with
`xcodebuild -project VEGA/VEGA.xcodeproj -scheme VEGA -sdk iphonesimulator build CODE_SIGNING_ALLOWED=NO`.

## My role

I designed and built TaxAI end to end: the product, the extraction pipeline, the API, the web app and the iOS client. I used AI coding agents (Claude Code, Cursor) under my specs and review. About 310 of the ~420 commits are my own.

## What isn't claimed

Extraction accuracy hasn't been benchmarked on a labelled invoice set yet. That's the next measurement: synthetic labelled invoices, field-level accuracy, and duplicate and unreadable-document cases. TaxAI organizes documents and VAT figures. It doesn't give tax or legal advice.

**License:** [MIT](LICENSE). Security issues: see [SECURITY.md](SECURITY.md).

The repository was published as a clean snapshot of the production codebase. The development history stays private. No credentials are committed: configuration comes from environment variables (see `.env.example`).
