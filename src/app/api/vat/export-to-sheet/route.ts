import { NextRequest, NextResponse } from 'next/server';
import { generateVatReport } from '@/lib/vat/service';
import { exportVATToSheet, VATReportSummary } from '@/lib/sheets/export';
import { getSettingsFirebase } from '@/lib/firebase/app-data';
import { getSessionUserOrNull } from '@/lib/server/user-session';

export async function POST(req: NextRequest) {
  const user = await getSessionUserOrNull(req);
  if (!user?.id || !user.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { period } = await req.json();

    if (!period) {
      return NextResponse.json({ error: 'Period is required' }, { status: 400 });
    }

    const userId = user.id;
    const { report } = await generateVatReport(userId, period);

    const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;

    const summary: VATReportSummary = {
      period: report.period,
      totalSales: report.totalSalesInclVat,
      zeroRatedSales: report.zeroRatedSales,
      exemptSales: report.exemptSales,
      outputVAT: report.outputVat,
      totalPurchases: report.totalPurchasesInclVat,
      inputVAT: report.inputVatClaimed,
      netVAT: report.netVat,
      status: report.amountDue > 0 ? 'Owed' : 'Refund',
    };

    const spreadsheetIdToken = await exportVATToSheet(
      user.accessToken,
      summary,
      (settings as { spreadsheetId?: string } | null)?.spreadsheetId || undefined,
    );

    return NextResponse.json({
      success: true,
      spreadsheetId: spreadsheetIdToken,
    });
  } catch (error) {
    console.error('VAT export-to-sheet error:', error);
    return NextResponse.json({ error: 'Export failed' }, { status: 500 });
  }
}
