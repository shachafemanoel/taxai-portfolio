# Auto-Invoice AI - Architecture & File Documentation

## Overview

AI-powered invoice and expense management system for Israeli freelancers/businesses.

**Tech Stack:** Next.js 15, React 18, TypeScript, Tailwind CSS, Firebase Firestore, Google Gemini AI, Gmail API, Google Drive, NextAuth

---

## Project Structure

```
Auto-invoice/
├── .env.example              # Environment variables template
├── .firebaserc               # Firebase project: taxai-1d1b4
├── firebase.json             # Firebase services config (Firestore, Storage, emulators)
├── firestore.rules           # Firestore security: /users/{userId}/* → auth.uid == userId
├── storage.rules             # Storage security: /users/{userId}/** → auth.uid == userId
├── package.json              # Dependencies & scripts (dev on port 3001)
├── tsconfig.json             # TypeScript config (path alias @/* → ./src/*)
├── tailwind.config.ts        # Tailwind with custom dark theme & Inter/Outfit fonts
├── postcss.config.js         # PostCSS for Tailwind
├── prisma/
│   └── schema.prisma         # Database schema (PostgreSQL + pgvector)
│
└── src/
    ├── app/                  # Next.js App Router
    │   ├── page.tsx          # Root → redirects to /dashboard
    │   ├── layout.tsx        # Root layout (RTL Hebrew, providers)
    │   ├── globals.css       # Dark theme CSS variables, .glass utility
    │   ├── dashboard/
    │   │   └── page.tsx      # Main dashboard (summary, lists, upload, chat)
    │   └── api/
    │       ├── auth/[...nextauth]/route.ts  # NextAuth endpoints
    │       ├── invoices/route.ts            # GET/POST invoices
    │       ├── invoices/[id]/route.ts       # GET/PUT/DELETE invoice
    │       ├── expenses/route.ts            # GET/POST expenses
    │       ├── expenses/[id]/route.ts       # GET/PUT/DELETE expense
    │       ├── upload/route.ts              # Upload file → AI analyze → save
    │       ├── gmail/import/route.ts        # Import from Gmail
    │       ├── reports/route.ts             # GET monthly summary
    │       ├── reports/send/route.ts        # POST email report to accountant
    │       ├── settings/route.ts            # GET/POST user settings
    │       ├── ai/chat/route.ts             # RAG chatbot endpoint
    │       └── firebase/status/route.ts     # Firebase config health check
    │
    ├── components/
    │   ├── dashboard/
    │   │   ├── InvoiceList.tsx      # Income invoices list + inline editing
    │   │   ├── ExpenseList.tsx      # Expenses list + inline editing
    │   │   ├── UploadInvoice.tsx    # File upload (camera/file → AI)
    │   │   ├── GmailImportDialog.tsx # Gmail import with sender config
    │   │   └── AIChatbot.tsx        # RAG-powered accounting chatbot
    │   ├── providers/
    │   │   ├── NextAuthProvider.tsx
    │   │   └── FirebaseAnalyticsProvider.tsx
    │   └── ui/                      # Shadcn UI primitives
    │       ├── button.tsx
    │       ├── card.tsx
    │       ├── input.tsx
    │       └── scroll-area.tsx
    │
    ├── lib/
    │   ├── auth.ts               # NextAuth config (Google OAuth + token refresh)
    │   ├── prisma.ts             # Prisma client singleton
    │   ├── runtime-config.ts     # APP_DATA_SOURCE check (firestore vs prisma)
    │   ├── utils.ts              # cn() class merger
    │   ├── server/
    │   │   └── user-session.ts   # getSessionUserOrNull() helper
    │   ├── firebase/
    │   │   ├── admin.ts          # Firebase Admin SDK init (server)
    │   │   ├── client.ts         # Firebase Web SDK init (client)
    │   │   ├── public-config.ts  # Firebase public config helpers
    │   │   ├── app-data.ts       # Firestore CRUD (invoices, expenses, settings)
    │   │   ├── firestore-sync.ts # Prisma → Firestore sync
    │   │   └── storage.ts        # Firebase Storage uploads
    │   ├── gmail/
    │   │   ├── client.ts         # Gmail API wrapper (list, get messages)
    │   │   ├── parser.ts         # PDF parsing, metadata extraction
    │   │   └── import.ts         # Gmail import orchestration
    │   ├── drive/
    │   │   └── client.ts         # Google Drive API (upload, folder management)
    │   ├── ai/
    │   │   ├── processor.ts      # Gemini AI invoice analysis
    │   │   └── rag.ts            # RAG: embeddings + vector search
    │   ├── reports/
    │   │   └── generator.ts      # Monthly summary calculations
    │   ├── email/
    │   │   └── sender.ts         # SMTP email (accountant reports)
    │   └── telegram/
    │       └── bot.ts            # Telegram bot for expense photos
    │
    └── types/
        └── next-auth.d.ts       # NextAuth type extensions
```

---

## Database Schema

### Firestore Structure (Primary)
```
/users/{userId}/
  ├── invoices/{id}
  │   ├── senderName, senderEmail
  │   ├── amount (before VAT), vat, totalAmount
  │   ├── withholdingTax (nullable)
  │   ├── date, period (YYYY-MM)
  │   ├── gmailMessageId (for dedup)
  │   ├── driveFileId, driveFileUrl
  │   ├── contentRaw, category, aiStatus
  │   └── createdAt
  │
  ├── expenses/{id}
  │   ├── description
  │   ├── amount, vat, totalAmount
  │   ├── date, category
  │   ├── imageUrl, driveFileId
  │   ├── gmailMessageId (for dedup)
  │   ├── contentRaw
  │   └── createdAt
  │
  └── meta/settings
      ├── accountantEmail, defaultVatRate (0.17)
      ├── withholdingTaxRate, driveFolderId
      ├── senders: [{name, query, type}]
      └── updatedAt
```

### Prisma Models (Alternative)
Same fields as Firestore + vector embeddings (pgvector 768d) on invoices/expenses for RAG search.

---

## Key Data Flows

### 1. Gmail Import
```
GmailImportDialog → POST /api/gmail/import
  → Query Gmail (sender queries + date range)
  → For each message:
    → Extract metadata + download PDF
    → Upload to Google Drive (YYYY/MM folders)
    → Save as invoice or expense (amounts = 0, status = MANUAL_REVIEW)
  → Dedup by gmailMessageId
```

### 2. File Upload
```
UploadInvoice → POST /api/upload (FormData)
  → PDF: parse text → Gemini analysis
  → Image: base64 → Gemini vision analysis
  → Upload to Drive (or Firebase Storage fallback)
  → Create invoice/expense with AI-extracted data
```

### 3. Monthly Report
```
Dashboard → GET /api/reports?period=YYYY-MM
  → Sum invoice amounts → totalIncome, vatIncome, withholdingTax
  → Sum expense amounts → totalExpenses, vatExpenses
  → vatToPay = vatIncome - vatExpenses
  → netProfit = totalIncome - totalExpenses - withholdingTax
```

### 4. Inline Editing
```
InvoiceList/ExpenseList → PUT /api/invoices/:id or /api/expenses/:id
  → Update amounts (auto-calc VAT at 17% from total)
  → onUpdate callback → refresh dashboard summary
```

### 5. AI Chatbot (RAG)
```
AIChatbot → POST /api/ai/chat
  → Embed user query (text-embedding-004)
  → Vector search similar invoices (pgvector cosine distance)
  → Gemini answers with invoice context (Hebrew)
```

---

## Authentication

- **Google OAuth** via NextAuth (JWT strategy)
- **Scopes:** email, gmail.readonly, drive.file
- **Token refresh:** Auto-refreshes access_token using refresh_token
- **Local dev bypass:** `FIREBASE_LOCAL_AUTH_BYPASS=true`

---

## Israeli Tax Features

| Feature | Details |
|---------|---------|
| VAT (מע"מ) | 17% rate, auto-calculated from total |
| Withholding Tax (ניכוי מס במקור) | Per-invoice, reduces net profit |
| vatToPay | vatIncome - vatExpenses |
| netProfit | totalIncome - totalExpenses - withholdingTax |
| Currency | ₪ (ILS) |
| Locale | Hebrew (he-IL), RTL |

---

## AI Models

| Model | Usage |
|-------|-------|
| gemini-3-flash-preview | Invoice extraction, chatbot responses |
| text-embedding-004 | RAG embeddings (768d vectors) |

---

## External Integrations

| Service | Purpose | Config |
|---------|---------|--------|
| Google OAuth | Authentication | GOOGLE_CLIENT_ID/SECRET |
| Gmail API | Import invoices | gmail.readonly scope |
| Google Drive | File storage | drive.file scope |
| Google Gemini | AI analysis | GOOGLE_AI_API_KEY |
| Firebase Firestore | Primary database | FIREBASE_* env vars |
| Firebase Storage | File fallback | FIREBASE_* env vars |
| SMTP (Nodemailer) | Email reports | SMTP_* env vars |
| Telegram (Telegraf) | Expense photos | TELEGRAM_BOT_TOKEN |

---

## API Quick Reference

| Method | Route | Purpose |
|--------|-------|---------|
| GET | /api/invoices?period=&limit= | List invoices |
| POST | /api/invoices | Create invoice |
| GET | /api/invoices/:id | Get invoice |
| PUT | /api/invoices/:id | Update invoice |
| DELETE | /api/invoices/:id | Delete invoice |
| GET | /api/expenses?period=&limit= | List expenses |
| POST | /api/expenses | Create expense |
| GET | /api/expenses/:id | Get expense |
| PUT | /api/expenses/:id | Update expense |
| DELETE | /api/expenses/:id | Delete expense |
| POST | /api/upload | Upload & AI-process file |
| POST | /api/gmail/import | Import from Gmail |
| GET | /api/reports?period= | Monthly summary |
| POST | /api/reports/send | Email report to accountant |
| GET/POST | /api/settings | User settings |
| POST | /api/ai/chat | RAG chatbot |
| GET | /api/firebase/status | Firebase health check |
