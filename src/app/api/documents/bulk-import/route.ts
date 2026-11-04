/**
 * POST /api/documents/bulk-import
 *
 * Batch-imports transactions from a CSV body.
 *
 * Accepted CSV columns (first row = header, case-insensitive):
 *   date         YYYY-MM-DD (required)
 *   type         "income" | "expense" (required)
 *   description  Free text — used as senderName (income) or description (expense)
 *   amount       Pre-VAT amount in ILS (number)
 *   vat          VAT amount in ILS (number)
 *   total        Total including VAT — if omitted, derived as amount+vat
 *   category     Expense/income category (see VAT_DEDUCTION_RULES keys)
 *   sender_name  Overrides description for income records
 *   invoice_number
 *   tax_id       Supplier/sender tax ID
 *   currency     3-letter code (default: ILS)
 *
 * The endpoint normalises amounts using normalizeIsraeliVatLine (same as scanner).
 *
 * Request:  Content-Type: text/csv  (raw CSV body)
 *           OR Content-Type: application/json { csv: "<csv string>" }
 *
 * Response: { imported: number, skipped: number, errors: [{row, message}] }
 */

import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { createInvoiceFirebase, createExpenseFirebase } from '@/lib/firebase/app-data';
import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';

// ── CSV parser (no external dependency) ───────────────────────────────────────

function parseCsv(text: string): Record<string, string>[] {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim());

  if (lines.length < 2) return [];

  const rawHeaders = splitCsvRow(lines[0]);
  const headers = rawHeaders.map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));

  return lines.slice(1).map((line) => {
    const values = splitCsvRow(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = (values[i] ?? '').trim();
    });
    return row;
  });
}

function splitCsvRow(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

// ── Row validation ─────────────────────────────────────────────────────────────

function validateRow(
  row: Record<string, string>,
  index: number,
): { ok: false; message: string } | { ok: true; type: 'income' | 'expense' } {
  const date = row.date || row['תאריך'] || '';
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return {
      ok: false,
      message: `שורה ${index + 2}: תאריך חסר או בפורמט שגוי (נדרש YYYY-MM-DD)`,
    };
  }

  const rawType = (row.type || row['סוג'] || '').toLowerCase();
  const type =
    rawType === 'income' || rawType === 'הכנסה'
      ? 'income'
      : rawType === 'expense' || rawType === 'הוצאה'
        ? 'expense'
        : null;

  if (!type) {
    return { ok: false, message: `שורה ${index + 2}: שדה type חסר או לא תקין (income/expense)` };
  }

  return { ok: true, type };
}

// ── Handler ────────────────────────────────────────────────────────────────────

export const POST = withTaxContextEnvelope(async (context, req) => {
    const user = { id: context.userId };

    // Accept raw CSV or JSON wrapper
    let csvText: string;
    const ct = req.headers.get('content-type') ?? '';
    if (ct.includes('application/json')) {
      const body = await req.json();
      if (typeof body?.csv !== 'string') {
        throw httpError('validation_error', 'Expected { csv: "<csv string>" }', 400);
      }
      csvText = body.csv;
    } else {
      csvText = await req.text();
    }

    if (!csvText.trim()) {
      throw httpError('validation_error', 'Empty CSV', 400);
    }

    const rows = parseCsv(csvText);
    if (rows.length === 0) {
      throw httpError('validation_error', 'No data rows found after header', 400);
    }

    // Cap to 500 rows per request to avoid timeout
    const MAX_ROWS = 500;
    const skippedDueToCap = Math.max(0, rows.length - MAX_ROWS);
    const processRows = rows.slice(0, MAX_ROWS);

    let imported = 0;
    let skipped = skippedDueToCap;
    const errors: Array<{ row: number; message: string }> = [];

    for (let i = 0; i < processRows.length; i++) {
      const row = processRows[i];
      const validation = validateRow(row, i);

      if (!validation.ok) {
        const errorMsg = 'message' in validation ? validation.message : 'Unknown validation error';
        errors.push({ row: i + 2, message: errorMsg });
        skipped++;
        continue;
      }

      try {
        const date = (row.date || row['תאריך']).trim();
        const rawAmount = parseFloat(row.amount || row['סכום'] || '0') || 0;
        const rawVat = parseFloat(row.vat || row['מעמ'] || row['מע"מ'] || '0') || 0;
        const rawTotal =
          parseFloat(row.total || row['סה"כ'] || row['סהכ'] || '0') ||
          rawAmount + rawVat;
        const currency = (row.currency || row['מטבע'] || 'ILS').toUpperCase();
        const category = row.category || row['קטגוריה'] || null;
        const invoiceNumber = row.invoice_number || row['מספר_חשבונית'] || null;

        // Normalise the VAT triple (same logic as scanner)
        const norm = normalizeIsraeliVatLine({
          amount: rawAmount,
          vat: rawVat,
          totalAmount: rawTotal,
          currency,
        });

        if (validation.type === 'income') {
          const senderName =
            row.sender_name || row['שם_שולח'] || row.description || row['תיאור'] || '';
          await createInvoiceFirebase(user.id, {
            senderName,
            senderEmail: row.sender_email || row['אימייל_שולח'] || '',
            senderTaxId: row.tax_id || row['ח.פ'] || null,
            amount: norm.amount,
            vat: norm.vat,
            totalAmount: norm.totalAmount,
            date,
            category,
            invoiceNumber,
            currency: norm.currency ?? currency,
            aiStatus: 'MANUAL_ENTRY',
          });
        } else {
          const description =
            row.description || row['תיאור'] || row.sender_name || row['שם_שולח'] || '';
          await createExpenseFirebase(user.id, {
            description,
            senderEmail: row.sender_email || row['אימייל_שולח'] || '',
            supplierTaxId: row.tax_id || row['ח.פ'] || null,
            amount: norm.amount,
            vat: norm.vat,
            totalAmount: norm.totalAmount,
            date,
            category,
            invoiceNumber,
            currency: norm.currency ?? currency,
            aiStatus: 'MANUAL_ENTRY',
          });
        }
        imported++;
      } catch (err) {
        errors.push({
          row: i + 2,
          message: `שורה ${i + 2}: שגיאה בשמירה — ${err instanceof Error ? err.message : String(err)}`,
        });
        skipped++;
      }
    }

    return {
      imported,
      skipped,
      total: rows.length,
      errors: errors.slice(0, 50), // cap error list for response size
    };
});
