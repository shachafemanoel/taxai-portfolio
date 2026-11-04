'use client';

/**
 * TaxReportForm — טופס 874 דוח מע"מ תקופתי
 * Professional Hebrew VAT Report Form matching Israeli Tax Authority format
 */

import { useRef } from 'react';
import { VATReport, VATSummary } from '@/lib/vat/types';
import { normalizeVatReportDeadline } from '@/lib/vat/calculator';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Printer, Download, CheckCircle2, Clock, AlertCircle } from 'lucide-react';

interface TaxReportFormProps {
  report: VATReport;
  summary?: VATSummary;
  businessName?: string;
  taxId?: string;
}

function fmt(n: number): string {
  return new Intl.NumberFormat('he-IL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(n));
}

function formatPeriodHebrew(period: string): string {
  const monthNames: Record<number, string> = {
    1: 'ינואר', 2: 'פברואר', 3: 'מרץ', 4: 'אפריל',
    5: 'מאי', 6: 'יוני', 7: 'יולי', 8: 'אוגוסט',
    9: 'ספטמבר', 10: 'אוקטובר', 11: 'נובמבר', 12: 'דצמבר',
  };
  const parts = period.split('-');
  if (parts.length === 3) {
    // bimonthly: 2026-01-02
    const year = parts[0];
    const m1 = parseInt(parts[1]);
    const m2 = parseInt(parts[2]);
    return `${monthNames[m1]}–${monthNames[m2]} ${year}`;
  } else if (parts.length === 2) {
    // monthly: 2026-01
    const year = parts[0];
    const m = parseInt(parts[1]);
    return `${monthNames[m]} ${year}`;
  }
  return period;
}

const STATUS_CONFIG = {
  draft: { label: 'טיוטה', color: 'bg-amber-500/20 text-amber-300 border-amber-500/30', icon: Clock },
  ready: { label: 'מוכן להגשה', color: 'bg-blue-500/20 text-blue-300 border-blue-500/30', icon: CheckCircle2 },
  submitted: { label: 'הוגש', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30', icon: CheckCircle2 },
  paid: { label: 'שולם', color: 'bg-purple-500/20 text-purple-300 border-purple-500/30', icon: CheckCircle2 },
};

export function TaxReportForm({ report, summary, businessName, taxId }: TaxReportFormProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const deadlineDate = normalizeVatReportDeadline(report.deadline);
  const deadlineStr = !Number.isNaN(deadlineDate.getTime())
    ? deadlineDate.toLocaleDateString('he-IL', { year: 'numeric', month: 'long', day: 'numeric' })
    : String(report.deadline);

  const statusCfg = STATUS_CONFIG[report.filingStatus] ?? STATUS_CONFIG.draft;
  const StatusIcon = statusCfg.icon;
  const isDue = report.amountDue > 0;

  const handlePrint = () => {
    const el = printRef.current;
    if (!el) return;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(`
      <!DOCTYPE html>
      <html lang="he" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <title>טופס 874 – דוח מע"מ תקופתי – ${formatPeriodHebrew(report.period)}</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: 'David', 'Arial', sans-serif; direction: rtl; background: white; color: #000; }
          .form-wrapper { max-width: 800px; margin: 0 auto; padding: 20px; }
          .header { text-align: center; border-bottom: 3px double #000; padding-bottom: 12px; margin-bottom: 16px; }
          .header h1 { font-size: 20px; font-weight: bold; }
          .header h2 { font-size: 14px; }
          .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 16px; }
          .meta-item { border: 1px solid #999; padding: 6px 10px; }
          .meta-item label { font-size: 10px; color: #666; display: block; }
          .meta-item span { font-size: 13px; font-weight: bold; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
          th { background: #e8e8e8; border: 1px solid #555; padding: 6px 10px; font-size: 12px; text-align: right; }
          td { border: 1px solid #999; padding: 6px 10px; font-size: 13px; }
          td.field-num { font-weight: bold; text-align: center; width: 50px; background: #f0f0f0; }
          td.amount { text-align: left; font-family: monospace; min-width: 120px; }
          td.total-row { background: #f8f8e8; font-weight: bold; }
          .summary-box { border: 2px solid #000; padding: 12px; margin-bottom: 16px; background: #fffde7; }
          .summary-box .amount-due { font-size: 22px; font-weight: bold; }
          .footer { font-size: 10px; color: #555; border-top: 1px solid #999; padding-top: 8px; text-align: center; }
          @media print { body { margin: 0; } }
        </style>
      </head>
      <body>
        ${el.innerHTML}
      </body>
      </html>
    `);
    win.document.close();
    win.focus();
    win.print();
  };

  const handleDownloadTxt = () => {
    const lines = [
      `דוח מע"מ תקופתי – טופס 874`,
      `תקופה: ${formatPeriodHebrew(report.period)}`,
      `עוסק: ${businessName ?? '—'}   ח.פ./ת.ז.: ${taxId ?? '—'}`,
      ``,
      `שדה 1  – סך מכירות (כולל מע"מ):           ₪${fmt(report.totalSalesInclVat)}`,
      `שדה 2  – עסקאות בשיעור אפס:               ₪${fmt(report.zeroRatedSales)}`,
      `שדה 3  – עסקאות פטורות:                   ₪${fmt(report.exemptSales)}`,
      `שדה 4  – מע"מ על עסקאות (פלט):            ₪${fmt(report.outputVat)}`,
      `שדה 5  – סך רכישות (כולל מע"מ):           ₪${fmt(report.totalPurchasesInclVat)}`,
      `שדה 6  – מע"מ תשומות (ניתן לניכוי):       ₪${fmt(report.inputVatClaimed)}`,
      `שדה 7  – מע"מ לתשלום / זכות:              ₪${fmt(report.netVat)}`,
      `שדה 8  – הפחתות ותיקונים:                 ₪${fmt(report.adjustments)}`,
      `שדה 9  – סך לתשלום:                       ₪${fmt(report.amountDue)}`,
      ``,
      `מועד הגשה: ${deadlineStr}`,
      `סטטוס: ${statusCfg.label}`,
      ``,
      `* דוח זה מחושב אוטומטית. יש לוודא מול רואה חשבון לפני הגשה.`,
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vat-report-${report.period}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Action Bar */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <Badge className={`${statusCfg.color} border flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold`}>
            <StatusIcon className="w-4 h-4" />
            {statusCfg.label}
          </Badge>
          <span className="text-slate-400 text-sm">
            מועד הגשה: <span className="text-white font-medium">{deadlineStr}</span>
          </span>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            className="border-white/10 text-white hover:bg-white/10 gap-2"
          >
            <Printer className="w-4 h-4" />
            הדפסה
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleDownloadTxt}
            className="border-white/10 text-white hover:bg-white/10 gap-2"
          >
            <Download className="w-4 h-4" />
            הורדת קובץ
          </Button>
        </div>
      </div>

      {/* The Printable Form */}
      <div ref={printRef} className="font-[David,Arial,sans-serif]" dir="rtl">
        {/* Form Header */}
        <div className="bg-slate-800/60 border border-white/10 rounded-2xl p-6 mb-4">
          <div className="text-center border-b border-white/10 pb-4 mb-4">
            <div className="text-xs text-slate-400 tracking-widest uppercase mb-1">מדינת ישראל · רשות המסים</div>
            <h2 className="text-2xl font-bold text-white mb-0.5">דוח מע&quot;מ תקופתי</h2>
            <div className="text-blue-400 font-bold text-lg">טופס 874</div>
            <div className="text-slate-300 text-sm mt-1">
              תקופת דיווח: <span className="font-bold text-white">{formatPeriodHebrew(report.period)}</span>
            </div>
          </div>

          {/* Business Info */}
          <div className="grid grid-cols-2 gap-3 mb-4">
            <FormMetaField label="שם עוסק / עסק" value={businessName ?? '—'} />
            <FormMetaField label="מספר עוסק (ח.פ. / ת.ז.)" value={taxId ?? '—'} highlight />
            <FormMetaField label="תקופת דיווח" value={formatPeriodHebrew(report.period)} />
            <FormMetaField label="מועד הגשה" value={deadlineStr} />
          </div>
        </div>

        {/* Section A: Sales (עסקאות) */}
        <FormSection title="חלק א׳ – עסקאות (מכירות)">
          <FormRow
            field="1"
            label="סך כל העסקאות (כולל מע&quot;מ) — Field 1"
            sublabel="מחזור עסקאות חייבות ופטורות"
            amount={report.totalSalesInclVat}
          />
          <FormRow
            field="2"
            label="עסקאות בשיעור אפס — Field 2"
            sublabel="ייצוא, מתן שירות לתושב חוץ וכד'"
            amount={report.zeroRatedSales}
            indent
          />
          <FormRow
            field="3"
            label="עסקאות פטורות ממע&quot;מ — Field 3"
            sublabel="עסקאות פטורות לפי חוק"
            amount={report.exemptSales}
            indent
          />
          <FormRow
            field="4"
            label='מע"מ על עסקאות (פלט) — Field 4'
            sublabel="המע&quot;מ שגביתם מלקוחות"
            amount={report.outputVat}
            highlight
          />
        </FormSection>

        {/* Section B: Purchases (תשומות) */}
        <FormSection title='חלק ב׳ – תשומות (רכישות)' className="mt-4">
          <FormRow
            field="5"
            label="סך כל הרכישות (כולל מע&quot;מ) — Field 5"
            sublabel="עלות הרכישות והשירותים שרכשתם"
            amount={report.totalPurchasesInclVat}
          />
          <FormRow
            field="6"
            label='מע"מ תשומות הניתן לניכוי — Field 6'
            sublabel="המע&quot;מ ששילמתם על רכישות מותרות לניכוי"
            amount={report.inputVatClaimed}
            highlight
          />
        </FormSection>

        {/* Section C: Net VAT (יתרה) */}
        <FormSection title='חלק ג׳ – חישוב המע"מ לתשלום' className="mt-4">
          <FormRow
            field="7"
            label='מע"מ לתשלום / זכות — Field 7'
            sublabel="שדה 4 פחות שדה 6"
            amount={report.netVat}
            highlight
          />
          <FormRow
            field="8"
            label="הפחתות ותיקונים — Field 8"
            sublabel="תיקוני דוחות קודמים, הנחות וכד'"
            amount={report.adjustments}
            indent
          />
          <FormRow
            field="9"
            label='סך המע"מ לתשלום — Field 9'
            sublabel={isDue ? 'סכום לתשלום לרשות המסים' : 'יתרת זכות להחזר'}
            amount={report.amountDue}
            isTotal
            isDue={isDue}
          />
        </FormSection>

        {/* Summary Box */}
        <div className={`mt-4 rounded-2xl border p-5 flex items-center justify-between ${
          isDue
            ? 'bg-orange-500/10 border-orange-500/30'
            : 'bg-emerald-500/10 border-emerald-500/30'
        }`}>
          <div className="flex items-center gap-3">
            {isDue ? (
              <AlertCircle className="w-8 h-8 text-orange-400" />
            ) : (
              <CheckCircle2 className="w-8 h-8 text-emerald-400" />
            )}
            <div>
              <p className={`text-sm font-bold ${isDue ? 'text-orange-300' : 'text-emerald-300'}`}>
                {isDue ? 'חבות מע"מ לתשלום' : 'יתרת זכות — מגיע החזר'}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {isDue
                  ? `יש לשלם עד ${deadlineStr} דרך פורטל רשות המסים`
                  : 'ניתן לבקש החזר דרך פורטל שע"מ'}
              </p>
            </div>
          </div>
          <div className="text-left">
            <p className="text-xs text-slate-400 mb-1">{isDue ? 'לתשלום' : 'להחזר'}</p>
            <p className={`text-3xl font-bold font-mono ${isDue ? 'text-orange-300' : 'text-emerald-300'}`}>
              ₪{fmt(report.amountDue)}
            </p>
          </div>
        </div>

        {/* Legal Note */}
        <div className="mt-4 p-4 bg-slate-800/30 rounded-xl border border-white/5">
          <p className="text-xs text-slate-500 leading-relaxed text-center">
            <span className="font-bold text-slate-400">הצהרה:</span> אני מצהיר/ה כי הפרטים המופיעים בדוח זה הינם נכונים ומלאים על פי הספרים שבידי.
            &nbsp;|&nbsp; דוח זה חושב אוטומטית על ידי מערכת Auto-Invoice. יש לאמת את הנתונים עם רואה החשבון שלך לפני הגשה סופית לרשות המסים.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── Sub-components ─── */

function FormMetaField({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-xl p-3 border ${highlight ? 'bg-blue-500/10 border-blue-500/30' : 'bg-white/5 border-white/10'}`}>
      <p className="text-[10px] text-slate-400 uppercase tracking-widest mb-0.5">{label}</p>
      <p className={`text-sm font-bold ${highlight ? 'text-blue-300' : 'text-white'}`}>{value}</p>
    </div>
  );
}

function FormSection({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-slate-800/50 border border-white/10 rounded-2xl overflow-hidden ${className}`}>
      <div className="px-5 py-3 bg-slate-700/40 border-b border-white/10">
        <h3 className="text-sm font-bold text-slate-200">{title}</h3>
      </div>
      <div className="divide-y divide-white/5">
        {children}
      </div>
    </div>
  );
}

function FormRow({
  field,
  label,
  sublabel,
  amount,
  highlight,
  isTotal,
  isDue,
  indent,
}: {
  field: string;
  label: string;
  sublabel: string;
  amount: number;
  highlight?: boolean;
  isTotal?: boolean;
  isDue?: boolean;
  indent?: boolean;
}) {
  const amountColor = isTotal
    ? isDue ? 'text-orange-300' : 'text-emerald-300'
    : highlight
    ? 'text-blue-300'
    : 'text-white';

  return (
    <div className={`flex items-center gap-4 px-5 py-3.5 ${isTotal ? 'bg-gradient-to-r from-white/5 to-transparent' : highlight ? 'bg-blue-500/5' : ''}`}>
      {/* Field Number Badge */}
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 ${
        isTotal ? 'bg-orange-500/20 text-orange-300' : highlight ? 'bg-blue-500/20 text-blue-300' : 'bg-white/10 text-slate-300'
      }`}>
        {field}
      </div>

      {/* Label */}
      <div className={`flex-1 ${indent ? 'pr-4' : ''}`}>
        <p className={`text-sm font-semibold ${isTotal ? 'text-white' : 'text-slate-200'}`}
          dangerouslySetInnerHTML={{ __html: label }} />
        <p className="text-xs text-slate-500 mt-0.5">{sublabel}</p>
      </div>

      {/* Amount */}
      <div className="text-left shrink-0">
        <p className={`font-mono font-bold text-lg ${amountColor}`}>
          ₪{fmt(amount)}
        </p>
      </div>
    </div>
  );
}
