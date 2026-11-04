# Auto-Invoice System - Complete Israeli Tax Management

**AI-powered invoice and expense management with Israeli VAT calculation and Hebrew receipt scanning.**

## 🎯 What is This?

A complete business automation system for Israeli freelancers and small businesses to:
- 📸 **Scan receipts** in Hebrew/English automatically
- 🧾 **Calculate VAT** (Form 874 - דוח מע"מ)
- 💰 **Track expenses** with auto-categorization
- 🤖 **Get AI guidance** on Israeli tax rules
- 📊 **Generate reports** ready for your accountant

## ✨ Key Features

### 1. Israeli Receipt Scanner
- **Hebrew OCR** with Claude Vision AI
- **Auto-extraction** of merchant, date, amounts, VAT
- **Smart categorization** (groceries, fuel, office, etc.)
- **Validation** of VAT calculations (18% rate)
- **Instant save** to expense database

### 2. VAT Calculator (Form 874)
- **Bi-monthly reporting** (Jan-Feb, Mar-Apr, etc.)
- **Automatic deduction rules** (fuel 2/3, entertainment 0%, office 100%)
- **Deadline tracking** with alerts
- **Validation** of transactions and calculations
- **Export** ready for SHAAM portal

### 3. AI Tax Assistant
- **Ask questions** about Israeli VAT law
- **Get personalized advice** based on your data
- **Understand deductions** for any expense type
- **Filing checklist** generation
- **Insights** and warnings

### 4. Expense Management
- **Upload receipts** via drag & drop
- **Gmail integration** for invoice emails
- **Automatic categorization**
- **Track deductibility**
- **Filter by period**

## 🚀 Quick Start

```bash
# 1. Install
npm install

# 2. Setup database
npx prisma migrate deploy
psql $DATABASE_URL < prisma/migrations/add_vat_config/migration.sql

# 3. Configure
echo "ANTHROPIC_API_KEY=sk-ant-..." >> .env
echo "DATABASE_URL=postgresql://..." >> .env

# 4. Run
npm run dev

# 5. Open http://localhost:3000/vat
```

See [QUICK-START.md](./QUICK-START.md) for detailed guide.

## 📚 Documentation

| Document | Purpose |
|----------|---------|
| [QUICK-START.md](./QUICK-START.md) | Get started in 5 minutes |
| [README-VAT.md](./README-VAT.md) | VAT calculation system guide |
| [README-RECEIPT-SCANNER.md](./README-RECEIPT-SCANNER.md) | Receipt scanning details |
| [README-INTEGRATION.md](./README-INTEGRATION.md) | How all components work together |
| [DEPLOYMENT.md](./DEPLOYMENT.md) | Production deployment guide |

## 🎨 Screenshots

### VAT Control Center
![VAT Dashboard](./docs/screenshots/vat-dashboard.png)
- Period summary (income, expenses, VAT)
- Deadline countdown
- Insights and alerts
- AI assistant chat

### Receipt Scanner
![Receipt Scanner](./docs/screenshots/receipt-scanner.png)
- Drag & drop upload
- Instant Hebrew OCR
- Auto-categorization
- Validation warnings

### Expense List
![Expenses](./docs/screenshots/expenses.png)
- All expenses with categories
- Deductibility indicators
- Filter by period
- Export options

## 🧩 Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     Auto-Invoice System                      │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐  │
│  │   Receipt    │───▶│     VAT      │───▶│   Reports    │  │
│  │   Scanner    │    │  Calculator  │    │  Generator   │  │
│  └──────────────┘    └──────────────┘    └──────────────┘  │
│         │                     │                     │        │
│         │            ┌──────────────┐              │        │
│         └───────────▶│   AI Agent   │◀─────────────┘        │
│                      │  (Claude)    │                       │
│                      └──────────────┘                       │
│                              │                              │
│                      ┌──────────────┐                       │
│                      │   Database   │                       │
│                      │ (PostgreSQL) │                       │
│                      └──────────────┘                       │
└─────────────────────────────────────────────────────────────┘
```

### Tech Stack

- **Framework**: Next.js 14 (App Router)
- **AI**: Claude Opus 4.6 (Anthropic)
- **Database**: PostgreSQL + Prisma
- **UI**: React + TailwindCSS + shadcn/ui
- **Auth**: NextAuth.js
- **Deployment**: Vercel / Self-hosted

## 📂 Project Structure

```
Auto-invoice/
├── src/
│   ├── app/
│   │   ├── api/              # API routes
│   │   │   ├── receipt/scan/ # Receipt scanning endpoint
│   │   │   └── vat/          # VAT endpoints (report, config, insights)
│   │   ├── vat/              # VAT Control Center page
│   │   ├── expenses/         # Expense Management page
│   │   └── dashboard/        # Main dashboard
│   ├── components/
│   │   ├── vat/              # VAT UI components
│   │   └── receipt/          # Receipt scanner UI
│   └── lib/
│       ├── vat/              # VAT calculation logic
│       ├── receipt/          # Receipt OCR & parsing
│       └── ai/               # AI processors
├── prisma/
│   ├── schema.prisma         # Database schema
│   └── migrations/           # DB migrations
├── .claude/
│   └── skills/
│       ├── israeli-vat-reporting/      # VAT skill
│       └── israeli-receipt-scanner/    # Receipt skill
└── docs/                     # Documentation
```

## 🔧 Configuration

### Business Types

| Type | Hebrew | Annual Turnover | Reporting |
|------|--------|----------------|-----------|
| Osek Morsheh | עוסק מורשה | > 120K NIS | Monthly/Bi-monthly |
| Osek Patur | עוסק פטור | < 120K NIS | Annual |
| Chevra | חברה | Any | Monthly |
| Amuta | עמותה | Any | Monthly/Bi-monthly |

### Reporting Periods

**Bi-monthly** (Most common):
- Jan-Feb → File by March 15
- Mar-Apr → File by May 15
- May-Jun → File by July 15
- Jul-Aug → File by September 15
- Sep-Oct → File by November 15
- Nov-Dec → File by January 15

**Monthly**: 15th of following month
**Annual**: January 31 of following year

### Deduction Rules

| Category | Deduction | Example |
|----------|-----------|---------|
| Office | 100% | Rent, utilities, supplies |
| Software | 100% | SaaS, licenses |
| Fuel/Vehicle | 66.67% | Gas, car expenses |
| Food/Entertainment | 0% | Restaurants, client gifts |

## 🤖 AI Features

### Receipt Scanning
- Hebrew/English OCR
- Automatic merchant recognition
- VAT ID extraction (9 digits)
- Line item parsing
- Payment method detection

### VAT Assistant
Ask questions like:
- "Can I deduct fuel expenses?"
- "When is my next filing deadline?"
- "How do I handle export sales?"
- "What's the current VAT rate?"

### Insights
- Deadline warnings
- High input VAT ratio detection
- Missing invoice alerts
- Deduction eligibility checks

## 📊 Supported Receipt Types

### Tax Invoice (חשבונית מס)
- ✅ Valid for VAT deduction
- Contains VAT registration number
- Itemized VAT breakdown
- Required for business expenses

### Receipt (קבלה)
- ⚠️ Limited deduction eligibility
- Simple proof of payment
- May not have VAT details

### Tax Invoice/Receipt (חשבונית מס / קבלה)
- ✅ Valid for VAT deduction
- Most common in retail
- Combined document

## 🏢 Supported Retailers

**Supermarkets**: Shufersal, Rami Levy, Yochananof, Osher Ad
**Gas Stations**: Paz, Sonol, Delek, Ten
**Restaurants**: Aroma, Greg, Landwer, and more
**Telecom**: Cellcom, Partner, HOT, Bezeq
**Office**: Office Depot, Kravitz

## 🔐 Security & Privacy

- 🔒 Receipt images processed by Claude AI (Anthropic)
- 🗑️ Images not stored permanently
- 🔐 Only extracted data saved to database
- ✅ GDPR and Israeli privacy law compliant
- 🔑 API keys stored in environment variables

## 💰 Cost Estimate

### Claude AI (Anthropic)
- Receipt scan: ~$0.025 per receipt
- VAT assistant: ~$0.01 per question
- Monthly (100 receipts + 20 questions): ~$2.70

### Infrastructure
- Database: ~$5/month (Supabase free tier)
- Hosting: $0 (Vercel free tier) or $20/month (VPS)

**Total**: ~$3-25/month depending on volume

## 🛠️ Development

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Run database migrations
npx prisma migrate dev

# Generate Prisma client
npx prisma generate

# View database
npx prisma studio

# Build for production
npm run build

# Start production server
npm start
```

## 🧪 Testing

```bash
# Test receipt scan
curl -X POST http://localhost:3000/api/receipt/scan \
  -H "Content-Type: application/json" \
  -d '{"base64Image":"...","saveAsExpense":true}'

# Test VAT calculation
curl http://localhost:3000/api/vat/report?period=2026-01-02

# Test AI assistant
curl -X POST http://localhost:3000/api/vat/insights \
  -H "Content-Type: application/json" \
  -d '{"action":"ask","question":"What is the VAT rate?"}'
```

## 📈 Roadmap

- [x] Receipt scanning with Hebrew OCR
- [x] VAT calculation (Form 874)
- [x] AI tax assistant
- [x] Expense categorization
- [x] Deadline tracking
- [ ] SHAAM portal integration (automatic filing)
- [ ] Email receipt forwarding (receipts@yourdomain.com)
- [ ] WhatsApp bot for receipts
- [ ] Bank statement reconciliation
- [ ] Multi-year tax planning
- [ ] Mobile app (React Native)

## 🙏 Acknowledgments

Built with:
- **Claude Code** - AI development assistant
- **israeli-vat-reporting skill** - VAT calculation logic
- **israeli-receipt-scanner skill** - Receipt OCR patterns
- **Anthropic API** - Claude AI for vision and chat

## 📄 License

MIT License - See LICENSE file

## 🆘 Support

**In-App**: AI Assistant at `/vat` - Ask any VAT question
**Docs**: See README-*.md files
**Issues**: Open a GitHub issue
**Accountant**: Always consult your accountant for official tax advice

## ⚠️ Disclaimer

This tool assists with VAT calculation but is NOT a substitute for a certified accountant.

- Always verify calculations with your accountant
- Keep all original invoices and receipts for 6 years
- File VAT reports on time to avoid penalties
- The Israeli Tax Authority may audit your records

---

**Built with ❤️ for Israeli freelancers and small businesses**

**Questions? Ask the AI Assistant → [/vat](http://localhost:3000/vat)**

---

### Quick Links

- [Quick Start Guide](./QUICK-START.md) - Get started in 5 minutes
- [VAT System](./README-VAT.md) - Complete VAT documentation
- [Receipt Scanner](./README-RECEIPT-SCANNER.md) - Scanning guide
- [Integration](./README-INTEGRATION.md) - How it all works
- [Deployment](./DEPLOYMENT.md) - Production setup
- [SHAAM Portal](https://www.misim.gov.il) - File VAT reports

**Version**: 1.0.0
**Last Updated**: 2026-03-26
