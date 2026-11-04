import { getAccountantReportData } from '@/lib/reports/generator';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';

export const GET = withTaxContextEnvelope(async (taxContext, req) => {
  const { searchParams } = new URL(req.url);
  const period = searchParams.get('period');

  return getAccountantReportData(taxContext.userId, period);
});
