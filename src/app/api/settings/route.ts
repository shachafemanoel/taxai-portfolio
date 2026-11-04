import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { getSettingsFirebase, upsertSettingsFirebase } from '@/lib/firebase/app-data';
import { normalizeSettingsPayload, normalizeSettingsRecord } from '@/lib/settings/normalize';

export const GET = withTaxContextEnvelope(async (context) => {
  const settings = await getSettingsFirebase(context.userId);
  return normalizeSettingsRecord(settings as Record<string, unknown> | null);
});

export const POST = withTaxContextEnvelope(async (context, req) => {
  const data = normalizeSettingsPayload(await req.json());
  const settings = await upsertSettingsFirebase(context.userId, data);
  return normalizeSettingsRecord(settings as Record<string, unknown> | null);
});
