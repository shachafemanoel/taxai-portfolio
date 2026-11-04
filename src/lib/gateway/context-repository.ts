import { getSettingsFirebase } from '@/lib/firebase/app-data';

export interface BusinessContext {
  businessId: string;
  businessName?: string | null;
  vatNumber?: string | null;
  country: string;
  reportingPeriod?: string | null;
  rawSettings?: Record<string, unknown> | null;
}

function buildFromFirebase(
  userId: string,
  settings: Record<string, unknown> | null,
): BusinessContext {
  return {
    businessId: userId,
    businessName: (settings?.businessName as string | undefined) ?? null,
    vatNumber: (settings?.taxId as string | undefined) ?? null,
    country: 'IL',
    reportingPeriod: (settings?.reportingPeriod as string | undefined) ?? null,
    rawSettings: settings,
  };
}

export async function loadBusinessContext(userId: string): Promise<BusinessContext> {
  const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
  return buildFromFirebase(userId, settings);
}
