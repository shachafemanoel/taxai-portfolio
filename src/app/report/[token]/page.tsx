import { notFound } from 'next/navigation';
import {
  getReportShareForTokenPage,
  incrementReportShareAccessCount,
} from '@/lib/firebase/report-shares';
import { formatReportingWindowLabel } from '@/lib/reporting/windows';
import { getVatReportSnapshot } from '@/lib/vat/snapshot-service';

interface ReportSummary {
  totalIncome: number;
  totalExpenses: number;
  vatIncome: number;
  vatExpenses: number;
  vatToPay: number;
  withholdingTax: number;
  netProfit: number;
}

interface InvoiceRow {
  date: string;
  sender: string;
  total: number;
  vat: number;
  withholdingTax: number;
  invoiceNumber?: string | null;
  senderTaxId?: string | null;
  link?: string | null;
}

interface ExpenseRow {
  date: string;
  description: string;
  total: number;
  vat: number;
  invoiceNumber?: string | null;
  supplierTaxId?: string | null;
  link?: string | null;
}

interface ReportData {
  period: string;
  userName: string;
  summary: ReportSummary;
  invoices: InvoiceRow[];
  expenses: ExpenseRow[];
  generatedAt: string;
  expiresAt?: string;
}

type ReportLookup =
  | { kind: 'ready'; report: ReportData }
  | { kind: 'unavailable'; status: 'expired' | 'revoked' };

async function fetchReport(token: string): Promise<ReportLookup | null> {
  const result = await getReportShareForTokenPage(token);
  if (!result) return null;

  if (result.status !== 'active') {
    return { kind: 'unavailable', status: result.status };
  }

  if (!result.share.snapshotId) return null;

  const snapshot = await getVatReportSnapshot(result.share.userId, result.share.snapshotId);
  if (!snapshot) return null;

  await incrementReportShareAccessCount(token);

  return {
    kind: 'ready',
    report: {
      period: snapshot.period,
      userName: '',
      summary: {
        totalIncome: snapshot.totalIncome,
        totalExpenses: snapshot.totalExpenses,
        vatIncome: snapshot.outputVat,
        vatExpenses: snapshot.inputVat,
        vatToPay: snapshot.netVat,
        withholdingTax: 0,
        netProfit: snapshot.totalIncome - snapshot.totalExpenses,
      },
      invoices: [],
      expenses: [],
      generatedAt: snapshot.generatedAt,
      expiresAt: result.share.expiresAt.toISOString(),
    },
  };
}

const fmt = (n: number) =>
  new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 }).format(n);

type ReportPageParams = { token: string }; // pragma: allowlist secret

export default async function PublicReportPage(props: {
  params: Promise<ReportPageParams>;
}) {
  const { token } = await props.params;
  const lookup = await fetchReport(token);
  if (!lookup) notFound();
  if (lookup.kind === 'unavailable') {
    return <UnavailableReport status={lookup.status} />;
  }

  const { report } = lookup;
  const { summary, invoices, expenses } = report;
  const incomeBeforeVat = summary.totalIncome - summary.vatIncome;
  const expenseBeforeVat = summary.totalExpenses - summary.vatExpenses;

  return (
    <div className="min-h-screen bg-slate-50 print:bg-white" dir="rtl">

      {/* Print button — hidden in print */}
      <div className="print:hidden bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
          Auto-Invoice AI — דוח מאומת
        </div>
        <button
          onClick={() => window.print()}
          className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-500 transition-colors"
        >
          הדפס / שמור PDF
        </button>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-8 space-y-8">

        {/* Header */}
        <div className="bg-gradient-to-l from-blue-700 to-blue-500 rounded-2xl p-8 text-white print:rounded-none">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-blue-200 text-sm font-medium mb-1">דוח חשבונאי</p>
              <h1 className="text-3xl font-bold">{formatReportingWindowLabel(report.period)}</h1>
              {report.userName && (
                <p className="text-blue-100 mt-1">{report.userName}</p>
              )}
            </div>
            <div className="text-left text-sm text-blue-200">
              <p>הופק ב:</p>
              <p className="font-medium text-white">
                {new Date(report.generatedAt).toLocaleDateString('he-IL')}
              </p>
              {report.expiresAt && (
                <>
                  <p className="mt-2">בתוקף עד:</p>
                  <p className="font-medium text-white">
                    {new Date(report.expiresAt).toLocaleDateString('he-IL')}
                  </p>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Summary grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <SummaryCard
            label="סה״כ הכנסות"
            value={fmt(summary.totalIncome)}
            sub={`לפני מע״מ: ${fmt(incomeBeforeVat)}`}
            color="emerald"
          />
          <SummaryCard
            label="סה״כ הוצאות"
            value={fmt(summary.totalExpenses)}
            sub={`לפני מע״מ: ${fmt(expenseBeforeVat)}`}
            color="rose"
          />
          <SummaryCard
            label="רווח נקי"
            value={fmt(summary.netProfit)}
            sub="הכנסות פחות הוצאות"
            color="blue"
          />
          <SummaryCard
            label="מע״מ לתשלום"
            value={fmt(Math.max(0, summary.vatToPay))}
            sub={summary.vatToPay < 0 ? 'זכות במע״מ' : 'חוב למע״מ'}
            color={summary.vatToPay >= 0 ? 'amber' : 'emerald'}
          />
        </div>

        {/* Tax breakdown */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 print:border-slate-300">
          <h2 className="text-lg font-bold text-slate-800 mb-4">פירוט מיסוי</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <TaxSection title="מע״מ עסקאות (הכנסות)">
              <TaxRow label="מחזור הכנסות" value={fmt(incomeBeforeVat)} />
              <TaxRow label="מע״מ שגבית (18%)" value={fmt(summary.vatIncome)} highlight />
            </TaxSection>
            <TaxSection title="מע״מ תשומות (הוצאות)">
              <TaxRow label="סך הוצאות" value={fmt(expenseBeforeVat)} />
              <TaxRow label="מע״מ תשומות (18%)" value={fmt(summary.vatExpenses)} highlight />
            </TaxSection>
            <TaxSection title="חשבון מע״מ">
              <TaxRow label="מע״מ עסקאות" value={fmt(summary.vatIncome)} />
              <TaxRow label="מע״מ תשומות" value={`(${fmt(summary.vatExpenses)})`} />
              <div className="border-t border-slate-200 mt-2 pt-2">
                <TaxRow
                  label={summary.vatToPay >= 0 ? 'לתשלום לרשות' : 'זכות מרשות'}
                  value={fmt(Math.abs(summary.vatToPay))}
                  bold
                  color={summary.vatToPay >= 0 ? 'amber' : 'emerald'}
                />
              </div>
              {summary.withholdingTax > 0 && (
                <TaxRow label="ניכוי מס במקור" value={fmt(summary.withholdingTax)} color="purple" />
              )}
            </TaxSection>
          </div>
        </div>

        {/* Invoices (income) */}
        <section>
          <h2 className="text-lg font-bold text-slate-800 mb-3">
            חשבוניות הכנסה
            <span className="text-sm font-normal text-slate-500 mr-2">({invoices.length} רשומות)</span>
          </h2>
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden print:border-slate-300">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 font-semibold uppercase">
                  <th className="px-4 py-3 text-right">מס׳ חשבונית</th>
                  <th className="px-4 py-3 text-right">תאריך</th>
                  <th className="px-4 py-3 text-right">לקוח</th>
                  <th className="px-4 py-3 text-right">ח.פ / ע.מ</th>
                  <th className="px-4 py-3 text-left">סה״כ</th>
                  <th className="px-4 py-3 text-left">מע״מ</th>
                  <th className="px-4 py-3 text-left">ניכוי מס</th>
                  <th className="px-4 py-3 text-center">קובץ</th>
                </tr>
              </thead>
              <tbody>
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      אין חשבוניות בתקופה זו
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv, i) => (
                    <tr key={i} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 text-slate-700">{inv.invoiceNumber || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{inv.date}</td>
                      <td className="px-4 py-3 font-medium text-slate-800">{inv.sender}</td>
                      <td className="px-4 py-3 text-slate-500 font-mono text-xs">{inv.senderTaxId || '—'}</td>
                      <td className="px-4 py-3 text-left font-semibold text-emerald-700">{fmt(inv.total)}</td>
                      <td className="px-4 py-3 text-left text-slate-600">{fmt(inv.vat)}</td>
                      <td className="px-4 py-3 text-left text-purple-700">
                        {inv.withholdingTax > 0 ? fmt(inv.withholdingTax) : '—'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {inv.link ? (
                          <a
                            href={inv.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-500 text-xs font-medium"
                          >
                            צפה
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                            </svg>
                          </a>
                        ) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {invoices.length > 0 && (
                <tfoot>
                  <tr className="bg-emerald-50 border-t-2 border-emerald-200 font-bold">
                    <td colSpan={4} className="px-4 py-3 text-slate-700">סה״כ הכנסות</td>
                    <td className="px-4 py-3 text-left text-emerald-700">{fmt(summary.totalIncome)}</td>
                    <td className="px-4 py-3 text-left text-slate-600">{fmt(summary.vatIncome)}</td>
                    <td className="px-4 py-3 text-left text-purple-700">
                      {summary.withholdingTax > 0 ? fmt(summary.withholdingTax) : '—'}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>

        {/* Expenses */}
        <section>
          <h2 className="text-lg font-bold text-slate-800 mb-3">
            הוצאות מוכרות
            <span className="text-sm font-normal text-slate-500 mr-2">({expenses.length} רשומות)</span>
          </h2>
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden print:border-slate-300">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 font-semibold uppercase">
                  <th className="px-4 py-3 text-right">מס׳ חשבונית</th>
                  <th className="px-4 py-3 text-right">תאריך</th>
                  <th className="px-4 py-3 text-right">תיאור / ספק</th>
                  <th className="px-4 py-3 text-right">ח.פ / ע.מ</th>
                  <th className="px-4 py-3 text-left">סה״כ</th>
                  <th className="px-4 py-3 text-left">מע״מ</th>
                  <th className="px-4 py-3 text-center">קובץ</th>
                </tr>
              </thead>
              <tbody>
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      אין הוצאות בתקופה זו
                    </td>
                  </tr>
                ) : (
                  expenses.map((exp, i) => (
                    <tr key={i} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 text-slate-700">{exp.invoiceNumber || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{exp.date}</td>
                      <td className="px-4 py-3 font-medium text-slate-800">{exp.description}</td>
                      <td className="px-4 py-3 text-slate-500 font-mono text-xs">{exp.supplierTaxId || '—'}</td>
                      <td className="px-4 py-3 text-left font-semibold text-rose-700">{fmt(exp.total)}</td>
                      <td className="px-4 py-3 text-left text-slate-600">{fmt(exp.vat)}</td>
                      <td className="px-4 py-3 text-center">
                        {exp.link ? (
                          <a
                            href={exp.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-500 text-xs font-medium"
                          >
                            צפה
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                            </svg>
                          </a>
                        ) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {expenses.length > 0 && (
                <tfoot>
                  <tr className="bg-rose-50 border-t-2 border-rose-200 font-bold">
                    <td colSpan={4} className="px-4 py-3 text-slate-700">סה״כ הוצאות</td>
                    <td className="px-4 py-3 text-left text-rose-700">{fmt(summary.totalExpenses)}</td>
                    <td className="px-4 py-3 text-left text-slate-600">{fmt(summary.vatExpenses)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>

        {/* Footer */}
        <div className="text-center text-xs text-slate-400 py-4 print:py-2">
          דוח זה נוצר אוטומטית על ידי Auto-Invoice AI •
          הקישור תקף עד התאריך שמוצג בראש הדוח
        </div>
      </div>
    </div>
  );
}

function UnavailableReport({ status }: { status: 'expired' | 'revoked' }) {
  const title = status === 'expired' ? 'הקישור לדוח פג תוקף' : 'הקישור לדוח בוטל';
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-6" dir="rtl">
      <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-sm font-medium text-slate-500 mb-2">Auto-Invoice AI</p>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        <p className="mt-3 text-slate-600">
          מטעמי אבטחה לא ניתן להציג נתונים פיננסיים דרך קישור שאינו פעיל.
        </p>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, sub, color }: {
  label: string;
  value: string;
  sub: string;
  color: 'emerald' | 'rose' | 'blue' | 'amber';
}) {
  const borders: Record<string, string> = {
    emerald: 'border-emerald-200 bg-emerald-50',
    rose: 'border-rose-200 bg-rose-50',
    blue: 'border-blue-200 bg-blue-50',
    amber: 'border-amber-200 bg-amber-50',
  };
  const values: Record<string, string> = {
    emerald: 'text-emerald-700',
    rose: 'text-rose-700',
    blue: 'text-blue-700',
    amber: 'text-amber-700',
  };
  return (
    <div className={`rounded-2xl border-2 p-5 ${borders[color]}`}>
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">{label}</p>
      <p className={`text-2xl font-bold ${values[color]}`}>{value}</p>
      <p className="text-xs text-slate-400 mt-1">{sub}</p>
    </div>
  );
}

function TaxSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide border-b border-slate-100 pb-2">{title}</h3>
      {children}
    </div>
  );
}

function TaxRow({ label, value, highlight, bold, color }: {
  label: string;
  value: string;
  highlight?: boolean;
  bold?: boolean;
  color?: string;
}) {
  const colorMap: Record<string, string> = {
    amber: 'text-amber-700',
    emerald: 'text-emerald-700',
    purple: 'text-purple-700',
  };
  return (
    <div className={`flex justify-between text-sm ${highlight ? 'font-medium' : ''} ${bold ? 'font-bold text-slate-800' : 'text-slate-600'}`}>
      <span>{label}</span>
      <span className={color ? colorMap[color] || '' : ''}>{value}</span>
    </div>
  );
}
