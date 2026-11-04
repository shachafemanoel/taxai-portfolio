/**
 * VAT Configuration API
 * Responses use the unified ApiEnvelope: { success, data, error, meta }.
 */

import { getGoogleDriveFolderIdFromEnv } from '@/lib/env/server-app-hosting-env';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { BusinessType, ReportingPeriod } from '@/lib/vat/types';
import { getSettingsFirebase, upsertSettingsFirebase } from '@/lib/firebase/app-data';
import { normalizeSettingsPayload, normalizeSettingsRecord } from '@/lib/settings/normalize';

export const GET = withTaxContextEnvelope(async (context) => {
  const settings = (await getSettingsFirebase(context.userId)) as Record<string, unknown> | null;
  const normalized = normalizeSettingsRecord(settings);

  return {
    businessType: (normalized.businessType as BusinessType) || 'osek_morsheh',
    reportingPeriod: (normalized.reportingPeriod as ReportingPeriod) || 'bimonthly',
    annualTurnover: Number(normalized.annualTurnover || 0),
    taxId: typeof normalized.taxId === 'string' ? normalized.taxId : '',
    businessName: typeof normalized.businessName === 'string' ? normalized.businessName : '',
    businessDescription:
      typeof normalized.businessDescription === 'string' ? normalized.businessDescription : '',
    expectedDocumentRules: Array.isArray(normalized.expectedDocumentRules)
      ? normalized.expectedDocumentRules
      : [],
    vatRate: Number(normalized.defaultVatRate || 0.18),
    driveFolderId:
      (typeof normalized.driveFolderId === 'string' ? normalized.driveFolderId : '') ||
      (getGoogleDriveFolderIdFromEnv() ?? ''),
    spreadsheetId: typeof normalized.spreadsheetId === 'string' ? normalized.spreadsheetId : '',
  };
});

export const POST = withTaxContextEnvelope(async (context, req) => {
  const body = await req.json();
  const {
    businessType,
    reportingPeriod,
    annualTurnover,
    taxId,
    businessName,
    businessDescription,
    expectedDocumentRules,
    vatRate,
    driveFolderId,
    spreadsheetId,
  } = body;

  if (businessType === 'chevra' && reportingPeriod !== 'monthly') {
    throw httpError('validation_error', 'Companies (chevra) must report monthly', 400);
  }

  if (businessType === 'osek_patur' && reportingPeriod !== 'annual') {
    throw httpError('validation_error', 'Osek Patur must report annually only', 400);
  }

  if (annualTurnover > 1_500_000 && reportingPeriod !== 'monthly') {
    throw httpError(
      'validation_error',
      'Annual turnover > 1.5M NIS requires monthly reporting',
      400,
    );
  }

  const data = normalizeSettingsPayload({
    businessType,
    reportingPeriod,
    annualTurnover,
    taxId,
    businessName,
    businessDescription,
    expectedDocumentRules,
    defaultVatRate: vatRate || 0.18,
    driveFolderId,
    spreadsheetId,
  });

  await upsertSettingsFirebase(context.userId, data);

  return { updated: true };
});
