'use client';

/**
 * Print-dedicated VAT Report page (Client-side)
 * Route: /vat/report/[period]
 * 
 * Fetches report data using the logged-in Firebase user's ID token.
 */

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/FirebaseAuthProvider';
import { TaxReportForm } from '@/components/vat/TaxReportForm';
import { VATReport } from '@/lib/vat/types';
import { Loader2, AlertCircle } from 'lucide-react';

export default function VATReportPrintPage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading: authLoading, getIdToken } = useAuth();
  const [report, setReport] = useState<VATReport | null>(null);
  const [config, setConfig] = useState<{ businessName?: string; taxId?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const period = params.period as string;

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.push('/');
      return;
    }

    async function fetchData() {
      try {
        const token = await getIdToken();
        const headers = { 'Authorization': `Bearer ${token}` };

        const [reportRes, configRes] = await Promise.all([
          fetch(`/api/vat/report?period=${period}`, { headers }),
          fetch('/api/vat/config', { headers })
        ]);

        if (!reportRes.ok) throw new Error('Failed to fetch report');
        
        // Routes return the unified envelope { success, data, error }.
        const reportEnvelope = await reportRes.json();
        const configEnvelope = configRes.ok ? await configRes.json() : null;

        setReport(reportEnvelope.data?.report ?? null);
        setConfig(configEnvelope?.data ?? null);
      } catch (err) {
        console.error('Fetch error:', err);
        setError('לא ניתן היה לטעון את הדוח');
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, [user, authLoading, period, router, getIdToken]);

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div dir="rtl" className="min-h-screen flex items-center justify-center bg-white text-black">
        <div className="text-center p-8 max-w-md">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold mb-2">{error || 'לא נמצאו נתונים'}</h1>
          <p className="text-gray-600 mb-6">לא נמצאו נתונים לתקופה {period}</p>
          <button 
            onClick={() => window.close()}
            className="px-6 py-2 bg-slate-800 text-white rounded-xl font-bold"
          >
            סגור
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; color: black !important; padding: 0 !important; margin: 0 !important; }
          .print-container { max-width: 210mm; margin: 0 auto; padding: 10mm; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        }
        @media screen {
          body { background: #0f172a; }
        }
      `}</style>

      <div className="no-print fixed top-4 right-4 flex gap-2 z-50">
        <button
          onClick={() => window.print()}
          className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-500 shadow-lg flex items-center gap-2"
        >
          <span>🖨️</span> הדפסה / שמירה כ-PDF
        </button>
        <button
          onClick={() => window.close()}
          className="px-4 py-2 bg-slate-800 text-white rounded-xl text-sm font-bold hover:bg-slate-700 border border-white/10"
        >
          סגור
        </button>
      </div>

      <div className="print-container min-h-screen bg-white py-12 px-6" dir="rtl">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-8 border-b-2 border-gray-800 pb-6 text-black">
            <div className="text-sm text-gray-500 mb-1">מדינת ישראל — רשות המסים בישראל</div>
            <h1 className="text-3xl font-bold text-gray-900 mb-1">דוח מס עסקאות / תשומות</h1>
            <div className="text-xl font-bold text-blue-800">טופס 874</div>
            {config?.businessName && (
              <div className="mt-3 text-base text-gray-700">
                <span className="font-semibold">{config.businessName}</span>
                {config.taxId && <span className="text-gray-500 mr-2">| מ.ע.: {config.taxId}</span>}
              </div>
            )}
          </div>

          <TaxReportForm
            report={report}
            businessName={config?.businessName}
            taxId={config?.taxId}
          />

          <div className="mt-8 pt-4 border-t border-gray-200 text-center text-[10px] text-gray-400">
            <p>דוח זה הופק אוטומטית על ידי מערכת Auto-Invoice • יש לאמת את הנתונים עם רואה החשבון לפני הגשה לרשות המסים</p>
            <p className="mt-1">
              להגשה: <a href="https://www.misim.gov.il" className="text-blue-600 underline" target="_blank" rel="noopener noreferrer">www.misim.gov.il</a>
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
