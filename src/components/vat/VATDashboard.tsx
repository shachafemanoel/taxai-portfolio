'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { VATInsight } from '@/lib/vat/types';
import { AlertCircle, CheckCircle, Info, Calendar, FileText, TrendingUp, TrendingDown, Receipt, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TaxReportForm } from './TaxReportForm';
import { useVatReport } from './useVatReport';

type VATDashboardProps = { period?: string };

export function VATDashboard({ period }: VATDashboardProps) {
  const { summary, currentReport, readiness, insights, loading, reload } = useVatReport(period);
  const [isExporting, setIsExporting] = useState(false);

  const generateReport = () => {
    if (!summary) return;
    reload();
  };

  const handleExportToSheets = async () => {
    if (!summary) return;
    setIsExporting(true);
    try {
      const response = await fetch('/api/vat/export-to-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period: summary.period }),
      });
      const data = await response.json();
      if (data.success) {
        alert(`נשלח בהצלחה לגליון: ${data.spreadsheetUrl}`);
        window.open(data.spreadsheetUrl, '_blank');
      } else {
        alert(`שגיאה בייצוא: ${data.error}`);
      }
    } catch (error) {
      alert('שגיאה בייצוא לגליון Google Sheets');
    } finally {
      setIsExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-20 space-y-4">
        <div className="w-12 h-12 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin" />
        <p className="text-slate-400 font-medium">טוען נתוני מע״מ...</p>
      </div>
    );
  }

  if (!summary) {
    return (
      <Card className="glass border-dashed border-2 border-white/10 p-12 text-center">
        <div className="w-16 h-16 bg-blue-500/10 rounded-2xl flex items-center justify-center mx-auto mb-6">
          <Receipt className="w-8 h-8 text-blue-400" />
        </div>
        <CardTitle className="text-white text-2xl mb-2">אין נתוני מע״מ זמינים</CardTitle>
        <CardDescription className="text-slate-400 max-w-sm mx-auto">
          לא נמצאו עסקאות לתקופה זו. התחילו בהעלאת חשבוניות או ייבוא מ-Gmail כדי לראות את תחזית המע״מ שלכם.
        </CardDescription>
      </Card>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div className="flex flex-col md:flex-row items-start md:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 mb-1">
            <div className="px-2 py-0.5 rounded-md bg-[#0f172a] text-slate-300 text-[10px] font-bold uppercase tracking-wider border border-white/10">
              VAT readiness
            </div>
          </div>
          <h2 className="text-3xl font-bold text-white tracking-tight font-outfit">מוכנות להגשת מע״מ</h2>
          <p className="text-slate-400 text-sm">המערכת מרכזת את מצב הדיווח עבור {summary.period} ומציפה רק מה שחוסם הגשה.</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="outline" className={cn(
            "px-4 py-2 rounded-xl border border-white/10 text-sm font-semibold shadow-none",
            summary.isDue ? "bg-[#0f172a] text-rose-300" : "bg-[#0f172a] text-emerald-300"
          )}>
            {summary.reportingPeriod === 'monthly' ? 'דיווח חודשי' : 'דיווח דו-חודשי'}
          </Badge>
        </div>
      </div>

      {readiness && (
        <div className="grid gap-4 md:grid-cols-3">
          <VatStatCard
            title="מוכן לדיווח"
            value={readiness.claimReadyInputVat}
            subtitle="מע״מ תשומות שניתן לכלול עכשיו"
            icon={CheckCircle}
            color="emerald"
          />
          <VatStatCard
            title="חסום להשלמה"
            value={readiness.blockedInputVat}
            subtitle={`${readiness.blockedExpenseCount} הוצאות דורשות השלמה`}
            icon={AlertCircle}
            color="orange"
          />
          <VatStatCard
            title="מועד הגשה"
            value={new Date(readiness.onlineDeadline).toLocaleDateString('he-IL')}
            subtitle="19 בחודש עד 18:30"
            icon={Calendar}
            color="blue"
            isTextValue
          />
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <VatStatCard
          title="מע״מ עסקאות"
          value={summary.outputVat}
          subtitle={`מתוך ₪${Number(summary.totalIncome).toLocaleString()} הכנסות`}
          icon={TrendingUp}
          color="blue"
        />
        <VatStatCard
          title="מע״מ תשומות"
          value={summary.claimReadyInputVat ?? summary.inputVat}
          subtitle={`מתוך ₪${Number(summary.totalExpenses).toLocaleString()} הוצאות`}
          icon={TrendingDown}
          color="rose"
        />
        <VatStatCard
          title="יתרת מע״מ נטו"
          value={summary.netVat}
          subtitle={summary.netVat > 0 ? 'חבות לתשלום' : 'יתרת זכות'}
          icon={Receipt}
          color={summary.netVat > 0 ? "orange" : "emerald"}
          isHighlight
        />
        <VatStatCard
          title="דדליין קרוב"
          value={`${summary.nextDeadline.getDate()}/${summary.nextDeadline.getMonth() + 1}`}
          subtitle={summary.isDue ? 'עבר את מועד הדיווח' : `עוד ${Math.ceil((summary.nextDeadline.getTime() - Date.now()) / (1000 * 60 * 60 * 24))} ימים`}
          icon={Calendar}
          color={summary.isDue ? "rose" : "blue"}
          isTextValue
        />
      </div>

      {/* Insights Section */}
      {insights.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h3 className="text-xl font-bold text-white font-outfit">תובנות והתראות חכמות</h3>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {insights.map((insight, index) => (
              <InsightAlert key={index} insight={insight} />
            ))}
          </div>
        </div>
      )}

      {readiness && (
        <Card className="border-white/10 bg-[#0b1220] shadow-none">
          <CardHeader>
            <CardTitle className="text-white text-xl font-outfit">מוכנות להגשת הדוח</CardTitle>
            <CardDescription className="text-slate-400">
              סטטוס ניכוי מע״מ תשומות, בדיקות תאימות ומסמכים שחסרים להשלמת ההגשה.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-2">
            <div>
              <h4 className="text-sm font-bold text-white mb-3">הערות מוכנות</h4>
              <div className="space-y-2">
                {readiness.readinessNotes.map((note, index) => (
                  <div key={index} className="rounded-xl border border-white/10 bg-[#0f172a] p-3 text-sm text-slate-200">
                    {note}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-bold text-white mb-3">הוצאות חסומות</h4>
              <div className="space-y-2">
                {readiness.blockedExpenses.length === 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#0f172a] p-3 text-sm text-emerald-300">
                    אין הוצאות חסומות כרגע.
                  </div>
                )}
                {readiness.blockedExpenses.slice(0, 5).map((expense) => (
                  <div key={expense.expenseId} className="rounded-xl border border-white/10 bg-[#0f172a] p-3 text-sm text-amber-100">
                    <div className="font-semibold">{expense.description || 'הוצאה ללא תיאור'}</div>
                    <div className="text-xs mt-1 opacity-80">
                      מע״מ חסום: ₪{expense.vat.toLocaleString()} · {expense.reviewReasons.join(' | ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="border-white/10 bg-[#0b1220] shadow-none">
        <CardHeader className="p-6 pb-3">
          <CardTitle className="text-base text-white font-outfit">פעולות הגשה</CardTitle>
          <CardDescription className="text-slate-400 text-xs">הדוח מחושב ברקע. רעננו או פתחו טופס רק כשאתם מוכנים להגיש.</CardDescription>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-2 space-y-4">
          <div className="flex flex-wrap gap-3">
            <Button 
              onClick={generateReport} 
              className="bg-blue-600 hover:bg-blue-500 h-10 px-6 rounded-lg text-sm font-semibold"
            >
              <FileText className="ml-2 h-4 w-4" />
              רענן דוח
            </Button>
            
            {currentReport && (
              <>
                <Button
                  variant="outline"
                  className="h-10 border-white/20 text-slate-200 hover:bg-white/5 rounded-lg px-4 text-sm"
                  onClick={() => window.open(`/vat/report/${currentReport.period}`, '_blank')}
                >
                  טופס 874
                </Button>
                <Button
                  variant="outline"
                  className="h-10 border-white/20 text-slate-200 hover:bg-white/5 rounded-lg px-4 text-sm"
                  onClick={() => window.open('https://www.misim.gov.il', '_blank')}
                >
                  פורטל שע״מ
                </Button>
                <Button
                  variant="outline"
                  disabled={isExporting}
                  className="h-10 border-white/20 text-slate-200 hover:bg-white/5 rounded-lg px-4 text-sm"
                  onClick={handleExportToSheets}
                >
                  {isExporting ? 'מייצא…' : 'ייצוא ל-Google Sheets'}
                </Button>
              </>
            )}
          </div>

          {currentReport && (
            <div className="mt-2">
              <TaxReportForm report={currentReport} summary={summary ?? undefined} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function VatStatCard({ title, value, subtitle, icon: Icon, color, isHighlight, isTextValue }: any) {
  const colors: any = { 
    blue: "text-blue-400 bg-blue-500/10 border-blue-500/20", 
    rose: "text-rose-400 bg-rose-500/10 border-rose-500/20", 
    emerald: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    orange: "text-orange-400 bg-orange-500/10 border-orange-500/20"
  };

  return (
    <Card className={cn(
      "border border-white/10 bg-[#0b1220] shadow-none transition-all duration-300 overflow-hidden",
      isHighlight && "bg-[#0f172a]"
    )}>
      <CardContent className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div className={cn("p-2.5 rounded-xl", colors[color])}>
            <Icon className="w-5 h-5" />
          </div>
          {isHighlight && (
            <div className="px-2 py-0.5 rounded-full bg-white text-slate-950 text-[9px] font-bold uppercase tracking-widest">NET BALANCE</div>
          )}
        </div>
        <div>
          <p className="text-xs text-slate-500 font-bold uppercase tracking-wider mb-1">{title}</p>
          <p className={cn(
            "text-2xl font-bold tracking-tight text-white",
            !isTextValue && (value > 0 ? "text-white" : "text-emerald-400")
          )}>
            {isTextValue ? value : `₪${Math.abs(Number(value) || 0).toLocaleString()}`}
          </p>
          <p className="text-[10px] text-slate-500 mt-1 font-medium">{subtitle}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function InsightAlert({ insight }: { insight: VATInsight }) {
  const variants: any = {
    error: "bg-rose-500/10 border-rose-500/20 text-rose-400",
    warning: "bg-amber-500/10 border-amber-500/20 text-amber-400",
    success: "bg-emerald-500/10 border-emerald-500/20 text-emerald-400",
    info: "bg-blue-500/10 border-blue-500/20 text-blue-400"
  };

  const icons: any = {
    error: AlertCircle,
    warning: AlertCircle,
    success: CheckCircle,
    info: Info
  };

  const Icon = icons[insight.severity] || Info;

  return (
    <div className={cn("p-4 rounded-2xl border flex gap-4 transition-all hover:bg-white/5", variants[insight.severity])}>
      <Icon className="w-6 h-6 shrink-0" />
      <div>
        <h4 className="text-sm font-bold mb-0.5">{insight.title}</h4>
        <p className="text-xs opacity-80 leading-relaxed font-medium">{insight.message}</p>
      </div>
    </div>
  );
}
