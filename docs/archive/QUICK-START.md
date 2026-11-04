# Quick Start - Auto-Invoice System

Get up and running with Israeli VAT management and receipt scanning in 5 minutes.

## 1. Install & Setup (2 minutes)

```bash
# Clone and install
git clone <your-repo>
cd Auto-invoice
npm install

# Set up environment
cp .env.example .env
# Edit .env and add:
# - DATABASE_URL
# - ANTHROPIC_API_KEY

# Set up database
npx prisma migrate deploy
npx prisma generate

# Apply VAT migration
psql $DATABASE_URL < prisma/migrations/add_vat_config/migration.sql
```

## 2. Start the App (1 minute)

```bash
npm run dev
```

Open http://localhost:3000

## 3. Configure VAT Settings (1 minute)

1. Go to http://localhost:3000/vat
2. Click "VAT Settings"
3. Select your business type:
   - **Osek Morsheh** (עוסק מורשה) - Most freelancers/small businesses
   - **Chevra** (חברה) - If you're a company
4. Enter your 9-digit tax ID (ח.פ)
5. Click "Save"

## 4. Upload Your First Receipt (1 minute)

1. Go to http://localhost:3000/expenses
2. Drag and drop a receipt photo (or click to upload)
3. Wait 2-3 seconds for AI to scan
4. Review extracted data:
   - Merchant name (Hebrew)
   - Total amount
   - VAT amount
   - Auto-category
5. Data automatically saved as expense

## 5. Generate VAT Report (30 seconds)

1. Go to http://localhost:3000/vat
2. Click "Generate Report"
3. Review Form 874 fields:
   - Output VAT (from sales)
   - Input VAT (from expenses)
   - Net VAT (what you owe/get refunded)
4. Download or file on SHAAM portal

## You're Done! 🎉

### What's Next?

**Daily Use**:
- Upload receipts as you get them → `/expenses`
- Check VAT balance anytime → `/vat`
- Ask VAT questions → AI Assistant on `/vat`

**Monthly/Bi-monthly**:
- Generate VAT report → `/vat` → "Generate Report"
- Review for errors/warnings
- File on [SHAAM Portal](https://www.misim.gov.il)
- Mark as submitted

**Tips**:
- Upload receipts immediately (before thermal paper fades)
- Keep photos of receipts for 6 years (tax authority requirement)
- Use AI Assistant for VAT questions
- Check deadline countdown on dashboard

## Common Tasks

### Upload Multiple Receipts
1. Go to `/expenses`
2. Upload receipts one by one
3. Each is automatically categorized and saved

### Check if Expense is Deductible
1. Go to `/vat`
2. Open AI Assistant
3. Ask: "Can I deduct [expense type]?"
4. Get instant answer

### Review Past Periods
1. Go to `/vat`
2. Select period from dropdown
3. Click "Generate Report"
4. View historical data

### Export for Accountant
1. Generate report on `/vat`
2. Click "Download"
3. Email to accountant

## Need Help?

**In-App**:
- AI Assistant on `/vat` - Ask any VAT question
- Hover over fields for tooltips
- Check warnings/alerts on dashboard

**Documentation**:
- [Full VAT Guide](./README-VAT.md)
- [Receipt Scanner Guide](./README-RECEIPT-SCANNER.md)
- [Integration Guide](./README-INTEGRATION.md)
- [Deployment Guide](./DEPLOYMENT.md)

**External**:
- [SHAAM Portal](https://www.misim.gov.il) - File VAT reports
- Your accountant - For official tax advice

## Troubleshooting

**Receipt scan failed?**
- Ensure good lighting and focus
- Try photographing on dark background
- Increase image contrast

**VAT calculation seems wrong?**
- Verify expenses are correctly categorized
- Check VAT IDs on invoices (9 digits)
- Ask AI Assistant for clarification

**Can't find a feature?**
- Main dashboard: `/dashboard`
- VAT control: `/vat`
- Expenses: `/expenses`
- Settings: `/vat` → "VAT Settings"

---

**Ready to manage your Israeli VAT like a pro!** 🚀

Questions? Open the AI Assistant and ask away.
