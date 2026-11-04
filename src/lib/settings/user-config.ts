import 'server-only';

import type { ReportingPeriod } from '@/lib/vat/types';
import { getSettingsFirebase } from '@/lib/firebase/app-data';
import { type ExpectedDocumentRule } from '@/lib/expected-documents';
import { normalizeSettingsRecord } from '@/lib/settings/normalize';

export interface UserSettingsConfig {
  reportingPeriod: ReportingPeriod;
  businessDescription: string;
  expectedDocumentRules: ExpectedDocumentRule[];
}

export async function getUserSettingsConfig(userId: string): Promise<UserSettingsConfig> {
  const settings = normalizeSettingsRecord(
    (await getSettingsFirebase(userId)) as Record<string, unknown> | null,
  );

  return {
    reportingPeriod: settings.reportingPeriod as ReportingPeriod,
    businessDescription: settings.businessDescription as string,
    expectedDocumentRules: settings.expectedDocumentRules as ExpectedDocumentRule[],
  };
}
