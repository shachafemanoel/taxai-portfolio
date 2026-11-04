# Israeli VAT Management System

This Auto-invoice app now includes a comprehensive Israeli VAT (מע"מ) management system based on the `israeli-vat-reporting` skill.

## Features

### 1. VAT Dashboard (`/vat`)
- Real-time VAT summary for the current period
- Output VAT, Input VAT, and Net VAT calculation
- Deadline tracking with alerts
- Period-based reporting (monthly/bi-monthly/annual)

### 2. VAT Report Generator
- Automatic Form 874 (דוח מס עסקאות) preparation
- Transaction validation
- Export to text format
- Direct link to SHAAM portal for filing

### 3. AI VAT Assistant
- Ask questions about Israeli VAT regulations
- Get personalized advice based on your data
- Understand deduction rules and compliance requirements
- Context-aware responses using your current VAT status

### 4. Smart Insights & Alerts
- Deadline warnings
- High input VAT ratio detection
- Missing invoice alerts
- Refund claim validation
- Large payment notifications

### 5. VAT Configuration
- Business type setup (Osek Morsheh, Osek Patur, Amuta, Chevra)
- Reporting period configuration
- Tax ID and business details
- Automatic validation of reporting requirements

## Business Types

| Type | Hebrew | Description | Reporting |
|------|--------|-------------|-----------|
| Osek Morsheh | עוסק מורשה | Licensed Dealer (>120K NIS/year) | Monthly or Bi-monthly |
| Osek Patur | עוסק פטור | Exempt Dealer (<120K NIS/year) | Annual only |
| Amuta | עמותה | Non-profit organization | Monthly or Bi-monthly |
| Chevra | חברה | Company Ltd | Monthly (required) |

## VAT Deduction Rules

The system automatically applies Israeli VAT deduction rules:

- **Fully Deductible (100%)**
  - Office rent and utilities
  - Professional services (accounting, legal)
  - Software and subscriptions
  - Marketing expenses

- **Partially Deductible (66.67%)**
  - Vehicle expenses (assumes 1/3 personal use)
  - Fuel costs

- **Non-Deductible (0%)**
  - Entertainment and meals
  - Gifts to clients
  - Fines and penalties

## Reporting Periods

### Bi-monthly (Most Common)
- Jan-Feb (deadline: Mar 15)
- Mar-Apr (deadline: May 15)
- May-Jun (deadline: Jul 15)
- Jul-Aug (deadline: Sep 15)
- Sep-Oct (deadline: Nov 15)
- Nov-Dec (deadline: Jan 15)

### Monthly
Required for:
- Companies (Chevra)
- Annual turnover > 1.5M NIS

## API Endpoints

### GET `/api/vat/report`
Query parameters:
- `action=summary` - Get current period summary
- `action=pending` - Get all pending periods
- `period=2026-01-02` - Generate report for specific period
- `adjustments=100` - Add manual adjustments

### POST `/api/vat/report`
Actions:
- `validate` - Validate transactions
- `submit` - Submit to SHAAM (not yet implemented)

### GET/POST `/api/vat/config`
Manage VAT configuration

### POST `/api/vat/insights`
Actions:
- `analyze` - Get AI insights for a report
- `ask` - Ask the VAT assistant a question

## Components

### `<VATDashboard />`
Main dashboard showing current period status, insights, and actions.

### `<VATAssistant />`
AI-powered chat assistant for VAT questions.

### `<VATConfigDialog />`
Business configuration dialog.

## Usage Example

```typescript
import { generateVatReport, getVatSummary } from '@/lib/vat';

// Get current summary
const summary = await getVatSummary(userId);
console.log(`Net VAT: ₪${summary.netVat}`);

// Generate report for a period
const { report, validation } = await generateVatReport(
  userId,
  '2026-01-02', // Jan-Feb 2026
  0 // adjustments
);

if (validation.valid) {
  console.log('Report is ready to file');
} else {
  console.log('Errors:', validation.errors);
}
```

## Integration with Existing Features

The VAT system integrates seamlessly with:
- **Invoice tracking** - Automatically calculates output VAT
- **Expense management** - Applies deduction rules for input VAT
- **AI processing** - Extracts VAT from documents
- **Reports** - Generates accountant-ready summaries
- **Email sender** - Sends reports to accountant

## Database Schema Updates

Run the migration to add VAT configuration:

```bash
# Apply migration
npx prisma migrate dev --name add_vat_config

# Or manually apply the SQL
psql $DATABASE_URL < prisma/migrations/add_vat_config/migration.sql
```

New fields added:
- Settings: `businessType`, `reportingPeriod`, `annualTurnover`, `taxId`, `businessName`
- Invoice: `senderTaxId`, `invoiceNumber`, `transactionType`
- Expense: `supplierTaxId`, `invoiceNumber`, `transactionType`, `isDeductible`

## Limitations & Future Enhancements

### Current Limitations
- SHAAM portal integration not implemented (manual filing required)
- Export sales detection is manual (type must be set)
- Firebase data source partially implemented

### Planned Features
- [ ] Direct SHAAM API integration for automatic filing
- [ ] OCR enhancement for tax ID extraction
- [ ] Export transaction auto-detection
- [ ] Multi-year VAT history and analytics
- [ ] Automatic reminder emails before deadlines
- [ ] Integration with accounting software exports

## Important Notes

⚠️ **This tool assists with VAT calculation but is NOT a substitute for a certified accountant.**

- Always verify calculations with your accountant
- Keep all original invoices and receipts
- Maintain valid tax invoices (חשבונית מס) for deductions
- File on time to avoid penalties (0.25%/week)
- Large refund claims may trigger audits

## Resources

- [SHAAM Portal](https://www.misim.gov.il) - Israeli Tax Authority
- [VAT Rate History](.claude/skills/israeli-vat-reporting/references/vat-regulations.md)
- [Special Cases Guide](.claude/skills/israeli-vat-reporting/references/special-cases.md)
- [Reporting Calendar](.claude/skills/israeli-vat-reporting/references/reporting-calendar.md)

## Support

For questions about VAT calculations or regulations:
1. Use the in-app VAT Assistant (`/vat`)
2. Consult the bundled skill documentation
3. Contact your accountant for official guidance

---

**Built with the israeli-vat-reporting skill for Claude Code**
