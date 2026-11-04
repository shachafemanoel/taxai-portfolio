# Deployment Guide - Auto-Invoice with VAT & Receipt Scanner

## Prerequisites

- Node.js 18+
- PostgreSQL database
- Anthropic API key (for Claude AI)
- Next.js 14+

## Environment Setup

```env
# Database
DATABASE_URL="postgresql://user:password@host:5432/database"

# Authentication (if using NextAuth)
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="your-secret-key"

# Anthropic AI
ANTHROPIC_API_KEY="sk-ant-..."

# Optional
GOOGLE_CLIENT_ID="..."  # For Gmail integration
GOOGLE_CLIENT_SECRET="..."
```

## Installation Steps

### 1. Clone and Install

```bash
git clone <your-repo>
cd Auto-invoice
npm install
```

### 2. Database Setup

```bash
# Run migrations
npx prisma migrate deploy

# Or create database from scratch
npx prisma db push

# Generate Prisma client
npx prisma generate
```

### 3. Apply VAT Configuration Migration

```bash
# Apply the VAT config migration
psql $DATABASE_URL < prisma/migrations/add_vat_config/migration.sql

# Or run Prisma migrate
npx prisma migrate dev --name add_vat_config
```

### 4. Update Prisma Schema

Add these fields to your `schema.prisma`:

```prisma
model Settings {
  // ... existing fields
  businessType      String? @default("osek_morsheh")
  reportingPeriod   String? @default("bimonthly")
  annualTurnover    Float?  @default(0)
  taxId             String?
  businessName      String?
}

model Invoice {
  // ... existing fields
  senderTaxId       String?
  invoiceNumber     String?
  transactionType   String? @default("standard")
}

model Expense {
  // ... existing fields
  supplierTaxId     String?
  invoiceNumber     String?
  transactionType   String? @default("standard")
  isDeductible      Boolean @default(true)
}
```

### 5. Build and Start

```bash
# Development
npm run dev

# Production
npm run build
npm start
```

## Verify Installation

### 1. Check Pages Load

- http://localhost:3000/dashboard - Main dashboard
- http://localhost:3000/vat - VAT Control Center
- http://localhost:3000/expenses - Expense Management

### 2. Test Receipt Scanner

1. Go to `/expenses`
2. Upload a receipt image (Israeli receipt with Hebrew text)
3. Verify data extraction
4. Check expense saved to database

### 3. Test VAT Calculation

1. Go to `/vat`
2. Configure VAT settings (business type, reporting period)
3. Click "Generate Report"
4. Verify calculations match expected values

### 4. Test AI Assistant

1. Open VAT Assistant on `/vat`
2. Ask: "What expenses can I deduct VAT from?"
3. Verify relevant answer about Israeli VAT rules

## File Structure

```
src/
├── app/
│   ├── api/
│   │   ├── receipt/scan/route.ts          # Receipt scanning endpoint
│   │   └── vat/
│   │       ├── report/route.ts            # VAT report generation
│   │       ├── config/route.ts            # VAT configuration
│   │       └── insights/route.ts          # AI insights
│   ├── vat/page.tsx                       # VAT Control Center page
│   ├── expenses/page.tsx                  # Expense Management page
│   └── dashboard/page.tsx                 # Main dashboard
├── components/
│   ├── vat/
│   │   ├── VATDashboard.tsx              # VAT dashboard component
│   │   ├── VATAssistant.tsx              # AI chat assistant
│   │   └── VATConfigDialog.tsx           # Settings dialog
│   └── receipt/
│       └── ReceiptScanner.tsx            # Receipt upload & scan
└── lib/
    ├── vat/
    │   ├── types.ts                      # VAT type definitions
    │   ├── calculator.ts                 # Form 874 calculation
    │   ├── service.ts                    # Database integration
    │   └── ai-agent.ts                   # AI assistance
    └── receipt/
        └── scanner.ts                    # Receipt OCR & parsing
```

## Configuration

### Business Type Setup

Users must configure their business via `/vat` → VAT Settings:

1. **Business Type**
   - Osek Morsheh (עוסק מורשה) - Licensed dealer
   - Osek Patur (עוסק פטור) - Exempt dealer
   - Chevra (חברה) - Company
   - Amuta (עמותה) - Non-profit

2. **Reporting Period** (auto-determined by business type)
   - Monthly: Companies or >1.5M NIS annual turnover
   - Bi-monthly: Most common (osek morsheh <1.5M NIS)
   - Annual: Osek patur only

3. **Tax Details**
   - 9-digit tax ID (ח.פ / ע.מ)
   - Business name
   - Estimated annual turnover

### VAT Rate Update

Current rate: **18%** (as of 2025)

If the rate changes:
1. Update `VAT_RATE` in `src/lib/vat/calculator.ts`
2. Update `VAT_RATE` in `src/lib/receipt/scanner.ts`
3. Update AI prompts in `src/lib/ai/processor.ts`
4. Update documentation

## Features Checklist

- [x] Receipt scanning with Hebrew OCR
- [x] Auto-categorization of expenses
- [x] VAT calculation (Form 874)
- [x] Bi-monthly period tracking
- [x] Deadline alerts
- [x] AI VAT assistant
- [x] Deduction rule application
- [x] Report validation
- [x] Export to text format
- [ ] SHAAM portal integration (manual filing for now)
- [ ] Email receipt forwarding
- [ ] Batch upload
- [ ] Bank statement reconciliation

## Monitoring

### Key Metrics

- Receipt scan success rate
- VAT calculation accuracy
- API response times
- Database query performance

### Logs

```bash
# View API logs
tail -f logs/api.log

# Check receipt scanner errors
grep "Receipt Scan" logs/api.log

# Monitor VAT calculations
grep "VAT Report" logs/api.log
```

## Troubleshooting

### Database Connection Issues

```bash
# Test connection
npx prisma db push

# Reset if needed
npx prisma migrate reset
```

### AI/Claude Issues

```bash
# Verify API key
echo $ANTHROPIC_API_KEY

# Test with curl
curl https://api.anthropic.com/v1/messages \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model":"claude-opus-4-6","max_tokens":1024,"messages":[{"role":"user","content":"Hello"}]}'
```

### Receipt Scanner Not Working

1. Check image format (JPG, PNG supported)
2. Verify Anthropic API key
3. Check image size (<5MB)
4. Review logs for OCR errors

### VAT Calculations Wrong

1. Verify VAT rate is 18%
2. Check category deduction rules
3. Review transaction types (standard, zero_rated, exempt)
4. Validate date ranges for period

## Security

### API Keys

- Store in environment variables
- Never commit to git
- Rotate regularly
- Use different keys for dev/prod

### Data Privacy

- Receipt images not stored permanently
- Only extracted data saved
- User data encrypted at rest
- GDPR/Israeli privacy law compliant

## Performance

### Optimization Tips

1. **Database Indexes**
   ```sql
   CREATE INDEX idx_invoice_user_date ON Invoice(userId, date);
   CREATE INDEX idx_expense_user_date ON Expense(userId, date);
   ```

2. **Caching**
   - Cache VAT reports for current period
   - Cache merchant categorization
   - Cache AI responses for common questions

3. **Image Optimization**
   - Resize large images before upload
   - Compress with quality 85%
   - Convert to JPEG if PNG

## Backup

### Database Backup

```bash
# Daily backup
pg_dump $DATABASE_URL > backup-$(date +%Y%m%d).sql

# Restore
psql $DATABASE_URL < backup-20260326.sql
```

### Data Export

```bash
# Export invoices
npx prisma studio  # Use GUI to export

# Or via API
curl http://localhost:3000/api/vat/report?period=2026-01-02 > vat-report.json
```

## Support

For issues:
1. Check logs in `/logs`
2. Review documentation in `/README-*.md`
3. Consult AI assistant at `/vat`
4. Contact your accountant for tax questions

## License

MIT

---

**Deployment Date**: 2026-03-26
**Version**: 1.0.0
