export type FreelancerBusinessType = 'osek_murshe' | 'osek_patur' | 'esek_zair';
export type FreelancerVatFilingFrequency = 'monthly' | 'bimonthly' | 'detailed' | 'annual';
export type AccountantPackageCadence = 'monthly' | 'bimonthly' | 'quarterly' | 'annual';

export interface FreelancerOpsProfile {
  businessType: FreelancerBusinessType;
  isEsekZair: boolean;
  vatFilingFrequency: FreelancerVatFilingFrequency;
  annualTurnoverEstimate: number | null;
  accountantName: string;
  accountantEmail: string;
  accountantPackageCadence: AccountantPackageCadence;
  deadlineAlertsEnabled: boolean;
  invoiceRemindersEnabled: boolean;
  utilityBillTrackingEnabled: boolean;
}

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function normalizeFreelancerBusinessType(value: unknown, isEsekZair?: unknown): FreelancerBusinessType {
  if (isEsekZair === true || value === 'esek_zair' || value === 'esek_zair_small_business') {
    return 'esek_zair';
  }

  if (
    value === 'osek_patur' ||
    value === 'exempt_dealer' ||
    value === 'patur'
  ) {
    return 'osek_patur';
  }

  return 'osek_murshe';
}

export function normalizeVatFilingFrequency(
  value: unknown,
  businessType: FreelancerBusinessType,
): FreelancerVatFilingFrequency {
  if (businessType === 'osek_patur' || businessType === 'esek_zair') return 'annual';
  if (value === 'monthly' || value === 'detailed' || value === 'annual') return value;
  return 'bimonthly';
}

export function normalizeAccountantPackageCadence(value: unknown): AccountantPackageCadence {
  if (value === 'monthly' || value === 'quarterly' || value === 'annual') return value;
  return 'bimonthly';
}

export function normalizeFreelancerOpsProfile(settings: Record<string, unknown> | null | undefined): FreelancerOpsProfile {
  const source = settings || {};
  const businessType = normalizeFreelancerBusinessType(source.businessType, source.isEsekZair);

  return {
    businessType,
    isEsekZair: businessType === 'esek_zair',
    vatFilingFrequency: normalizeVatFilingFrequency(
      source.vatFilingFrequency ?? source.reportingPeriod,
      businessType,
    ),
    annualTurnoverEstimate: asNullableNumber(source.annualTurnoverEstimate ?? source.annualTurnover),
    accountantName: asTrimmedString(source.accountantName),
    accountantEmail: asTrimmedString(source.accountantEmail),
    accountantPackageCadence: normalizeAccountantPackageCadence(source.accountantPackageCadence),
    deadlineAlertsEnabled: asBoolean(source.deadlineAlertsEnabled, true),
    invoiceRemindersEnabled: asBoolean(source.invoiceRemindersEnabled, true),
    utilityBillTrackingEnabled: asBoolean(source.utilityBillTrackingEnabled, true),
  };
}

export function serializeFreelancerOpsProfilePayload(payload: unknown): Record<string, unknown> {
  const input =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? camelCaseKeys(payload as Record<string, unknown>)
      : {};
  const profile = normalizeFreelancerOpsProfile(input);

  return {
    businessType: profile.businessType,
    isEsekZair: profile.isEsekZair,
    vatFilingFrequency: profile.vatFilingFrequency,
    reportingPeriod: profile.vatFilingFrequency === 'detailed' ? 'monthly' : profile.vatFilingFrequency,
    annualTurnoverEstimate: profile.annualTurnoverEstimate,
    accountantName: profile.accountantName,
    accountantEmail: profile.accountantEmail,
    accountantPackageCadence: profile.accountantPackageCadence,
    deadlineAlertsEnabled: profile.deadlineAlertsEnabled,
    invoiceRemindersEnabled: profile.invoiceRemindersEnabled,
    utilityBillTrackingEnabled: profile.utilityBillTrackingEnabled,
  };
}

function camelCaseKeys(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [
      key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()),
      value,
    ]),
  );
}
