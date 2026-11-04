/**
 * Per-user VAT deduction config, stored at users/{uid}/meta/vatDeductionConfig.
 * Absent doc ⇒ defaults derived from the business type in user settings
 * (osek_patur cannot deduct input VAT; everyone else gets the code defaults).
 */

import { users } from '@/lib/firebase/shared';
import { getSettingsFirebase } from '@/lib/firebase/app-data';
import {
  DeductionBusinessType,
  DeductionRuleOverride,
  VatDeductionConfig,
  defaultRulesFor,
} from './category-types';

function configRef(userId: string) {
  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');
  return u.collection('meta').doc('vatDeductionConfig');
}

function normalizeBusinessType(raw: unknown): DeductionBusinessType {
  // Settings store 'osek_patur' | 'osek_morsheh' | 'chevra' | ... — only patur
  // changes deduction behavior; everything else uses the morshe defaults.
  return raw === 'osek_patur' ? 'osek_patur' : 'osek_morshe';
}

async function businessTypeFromSettings(userId: string): Promise<DeductionBusinessType> {
  try {
    const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
    return normalizeBusinessType(settings?.businessType);
  } catch {
    return 'osek_morshe';
  }
}

export async function getDeductionConfig(userId: string): Promise<VatDeductionConfig> {
  const snap = await configRef(userId).get();
  if (snap.exists) {
    const data = snap.data() as Partial<VatDeductionConfig>;
    const businessType = normalizeBusinessType(data.business_type);
    return {
      business_type: businessType,
      rules: { ...defaultRulesFor(businessType), ...(data.rules ?? {}) },
      updated_at: data.updated_at ?? new Date(0).toISOString(),
    };
  }

  const businessType = await businessTypeFromSettings(userId);
  return {
    business_type: businessType,
    rules: defaultRulesFor(businessType),
    updated_at: new Date(0).toISOString(),
  };
}

export async function updateDeductionConfig(
  userId: string,
  patch: {
    business_type?: DeductionBusinessType;
    rules?: Record<string, DeductionRuleOverride>;
  },
): Promise<VatDeductionConfig> {
  const current = await getDeductionConfig(userId);
  const businessType = patch.business_type ?? current.business_type;

  // Switching business type resets rules to that type's defaults unless the
  // same request also provides explicit rules.
  const baseRules =
    patch.business_type && patch.business_type !== current.business_type
      ? defaultRulesFor(businessType)
      : current.rules;

  const next: VatDeductionConfig = {
    business_type: businessType,
    rules: { ...baseRules, ...(patch.rules ?? {}) },
    updated_at: new Date().toISOString(),
  };

  await configRef(userId).set(next);
  return next;
}
