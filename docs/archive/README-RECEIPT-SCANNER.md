# Israeli Receipt Scanner Integration

The Auto-invoice app now includes an AI-powered Israeli receipt scanner that automatically extracts data from receipt photos and PDFs.

## Features

### 1. Automatic OCR with Hebrew Support
- Reads mixed Hebrew (RTL) and English (LTR) text
- Handles thermal receipt paper (even faded)
- Works with photos, scans, and PDFs
- Supports all major Israeli retailers

### 2. Smart Data Extraction
Automatically extracts:
- Merchant name (Hebrew and English)
- VAT registration number (9-digit עוסק מורשה)
- Date and time (Israeli DD/MM/YYYY format)
- Line items with quantities and prices
- Subtotal, VAT (18%), and total amounts
- Payment method (credit card, cash, etc.)
- Receipt/invoice number

### 3. Auto-Categorization
Automatically categorizes expenses based on merchant:
- **Groceries** (מזון ומכולת): Shufersal, Rami Levy, Yochananof, etc.
- **Fuel** (דלק): Paz, Sonol, Delek, Ten
- **Office Supplies** (ציוד משרדי): Office Depot, Kravitz
- **Food & Entertainment** (ארוחות): Restaurants, cafes
- **Transportation** (תחבורה): Parking, tolls
- **Software** (תוכנה): SaaS subscriptions
- **Telecom** (תקשורת): Cellcom, Partner, HOT
- And many more...

### 4. Validation & Warnings
- Validates VAT calculation (18% rate)
- Checks total = subtotal + VAT
- Flags missing VAT registration numbers
- Warns about deduction eligibility

### 5. Seamless Integration
- Automatically saves expenses to database
- Feeds into VAT calculation system
- Applies deduction rules based on category
- Links to monthly reports

## Supported Receipt Types

### Tax Invoice (חשבונית מס)
- Contains VAT registration number
- Itemized VAT breakdown
- Valid for VAT deduction
- Required for business expenses

### Receipt (קבלה)
- Simple proof of payment
- May not have VAT breakdown
- Limited deduction eligibility

### Tax Invoice/Receipt (חשבונית מס / קבלה)
- Most common in retail
- Combined document
- Valid for VAT deduction if from osek murshe

## Common Israeli Retailers Supported

### Supermarkets
- Shufersal (שופרסל)
- Rami Levy (רמי לוי)
- Yochananof (יוחננוף)
- Osher Ad (אושר עד)
- Hatzi Hinam (חצי חינם)
- Victory (ויקטורי)

### Gas Stations
- Paz (פז)
- Sonol (סונול)
- Delek (דלק)
- Ten (תן)

### Restaurants & Cafes
- Aroma (ארומה)
- Greg (גרג)
- Landwer (לנדוור)
- And any other restaurants

### Telecom
- Cellcom (סלקום)
- Partner (פרטנר)
- HOT (הוט)
- Bezeq (בזק)

## Usage

### Web Interface

Visit `/expenses` and use the Receipt Scanner component:

```tsx
import { ReceiptScanner } from '@/components/receipt/ReceiptScanner';

<ReceiptScanner />
```

1. Drag and drop receipt image
2. Or click to upload
3. Wait for AI to scan (2-3 seconds)
4. Review extracted data
5. Automatically saved as expense

### API

```typescript
// Scan a receipt
const response = await fetch('/api/receipt/scan', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    base64Image: base64String, // Base64 encoded image
    text: optionalOcrText, // Optional: pre-extracted text
    saveAsExpense: true, // Automatically save to database
  }),
});

const { scannedReceipt, expense } = await response.json();
```

### Programmatic Usage

```typescript
import { scanReceipt, receiptToExpense } from '@/lib/receipt/scanner';

// Scan receipt
const receipt = await scanReceipt(base64Image);

console.log(`Merchant: ${receipt.merchant.nameHe}`);
console.log(`Total: ₪${receipt.total}`);
console.log(`VAT: ₪${receipt.vatAmount}`);
console.log(`Category: ${receipt.categoryHe}`);

// Convert to expense format
const expenseData = receiptToExpense(receipt);

// Save to database
await prisma.expense.create({ data: expenseData });
```

## Data Structure

### ScannedReceipt
```typescript
{
  documentType: 'tax_invoice' | 'receipt' | 'tax_invoice_receipt' | 'proforma',
  merchant: {
    nameHe: string,        // Hebrew name
    nameEn?: string,       // English name
    vatRegistration?: string,  // 9-digit number
    branch?: string,
    address?: string
  },
  documentNumber?: string,  // Receipt/invoice number
  date: string,            // YYYY-MM-DD
  time?: string,
  items: [
    {
      description: string,
      quantity: number,
      unitPrice: number,
      total: number
    }
  ],
  subtotal: number,
  vatRate: number,         // 0.18
  vatAmount: number,
  total: number,
  currency: string,        // 'ILS'
  payment: {
    method: 'credit_card' | 'cash' | 'bank_transfer' | 'digital_wallet',
    cardLastFour?: string,
    installments: number
  },
  category: string,        // English
  categoryHe: string,      // Hebrew
  warnings?: string[]      // Validation warnings
}
```

## Integration with VAT System

The receipt scanner automatically:

1. **Categorizes expenses** for proper VAT deduction
2. **Extracts VAT amounts** for input VAT calculation
3. **Validates tax invoices** (checks for VAT registration)
4. **Applies deduction rules** based on category:
   - Fuel: 66.67% deductible (2/3)
   - Entertainment: 0% deductible
   - Office: 100% deductible
5. **Feeds into VAT reports** (Form 874)

## Tips for Best Results

### Photo Quality
- Good lighting (natural light is best)
- Keep camera steady
- Capture entire receipt
- Avoid shadows and glare
- 300 DPI minimum for scans

### Receipt Condition
- Flatten curled receipts
- Smooth out wrinkles
- If faded, increase contrast
- Scan before thermal paper degrades

### Common Issues

**Hebrew text scrambled?**
- Ensure the receipt is straight (not rotated)
- Try photographing on a dark background
- Increase image contrast

**Wrong amounts?**
- Check if receipt has multiple sections
- Verify subtotal vs. total
- Some items may be VAT-exempt

**Missing VAT number?**
- Receipt may be from osek patur (exempt dealer)
- Not eligible for VAT deduction
- Still useful for expense tracking

## Validation Rules

The scanner validates:

1. **VAT Calculation**: `vatAmount ≈ subtotal × 0.18`
2. **Total Calculation**: `total ≈ subtotal + vatAmount`
3. **VAT ID Format**: Exactly 9 digits
4. **Date Format**: Valid Israeli date (DD/MM/YYYY)
5. **Currency**: Defaults to ILS for Israeli receipts

Tolerance: ±₪0.10 for rounding differences

## Model Providers

- `invoice_data_extraction` for primary OCR/field extraction
- `gemma` (primary) with `openai` / `gemini` soft fallbacks
- `gemma` (Hugging Face Gemma vision models) as configurable primary or fallback extractor

Provider routing is controlled by:
- `INVOICE_PROCESSING_OCR_PROVIDER` (`extraction_api | openai | gemma | hybrid`)
- `INVOICE_FALLBACK_PROVIDER` (`gemma | openai | gemini`)
- Gemma runtime env vars in `.env.example` (`HUGGINGFACE_API_KEY`, `GEMMA_MODEL_ID`, `GEMMA_VISUAL_TOKEN_BUDGET`)

## Privacy & Security

- Images are processed by the configured document AI provider(s)
- No images stored permanently
- Only extracted data saved to database
- GDPR and Israeli privacy law compliant

## Limitations

- Requires a vision-capable model provider (Gemma 4 recommended)
- Handwritten receipts not supported
- Very faded receipts may fail
- Non-Israeli receipts not optimized
- Requires internet connection

## Future Enhancements

- [ ] Batch upload multiple receipts
- [ ] Email receipt forwarding (forward@yourdomain.com)
- [ ] WhatsApp integration
- [ ] Offline OCR with Tesseract fallback
- [ ] Multi-language receipt support
- [ ] Receipt duplicate detection
- [ ] Automatic matching with bank transactions

## Related Documentation

- [VAT System](./README-VAT.md) - Israeli VAT reporting
- [israeli-vat-reporting skill](/.claude/skills/israeli-vat-reporting/SKILL.md)
- [israeli-receipt-scanner skill](/.claude/skills/israeli-receipt-scanner/SKILL.md)

## Cost Estimation

Using Gemma 4 via Hugging Face Inference:
- Cost and throughput vary by endpoint/hardware quota
- For high volume, consider dedicated inference endpoints and batching

---

**Built with the israeli-receipt-scanner workflow**
