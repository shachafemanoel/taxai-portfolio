import {
  sanitizeExpectedDocumentRules,
  serializeExpectedDocumentRules,
  type ExpectedDocumentRule,
} from '@/lib/expected-documents';
import {
  normalizeAccountantPackageCadence,
  normalizeFreelancerBusinessType,
  normalizeVatFilingFrequency,
} from '@/lib/freelancer-ops/profile';

type SettingsRecord = Record<string, unknown>;
export type NormalizedSettingsRecord = SettingsRecord & {
  reportingPeriod: string;
  businessDescription: string;
  expectedDocumentRules: ExpectedDocumentRule[];
  onboardingStep: string;
  primaryUseCase: string;
  industryTemplate: string;
  businessType: string;
  isEsekZair: boolean;
  vatFilingFrequency: string;
  accountantName: string;
  accountantEmail: string;
  accountantPackageCadence: string;
  deadlineAlertsEnabled: boolean;
  invoiceRemindersEnabled: boolean;
  utilityBillTrackingEnabled: boolean;
};

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : value;
}

function normalizeReportingPeriod(value: unknown) {
  return value === 'monthly' || value === 'annual' || value === 'bimonthly'
    ? value
    : 'bimonthly';
}

function normalizeEmailList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .map((item) => (typeof item === 'string' ? item.trim().toLowerCase() : ''))
        .filter(Boolean),
    ),
  );
}

function normalizeSenders(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const sender = item as Record<string, unknown>;
      const name = typeof sender.name === 'string' ? sender.name.trim() : '';
      const query = typeof sender.query === 'string' ? sender.query.trim() : '';
      const type = sender.type === 'expense' ? 'expense' : sender.type === 'income' ? 'income' : null;
      if (!name || !query || !type) return null;
      return { name, query, type };
    })
    .filter(Boolean);
}

function normalizeReportingFrequency(value: unknown) {
  return value === 'bimonthly' ? 'bimonthly' : 'monthly';
}

export function normalizeSettingsRecord(
  settings: SettingsRecord | null | undefined,
): NormalizedSettingsRecord {
  const base = settings ? { ...settings } : {};
  const businessType = normalizeFreelancerBusinessType(base.businessType, base.isEsekZair);
  const vatFilingFrequency = normalizeVatFilingFrequency(
    base.vatFilingFrequency ?? base.reportingPeriod,
    businessType,
  );

  return {
    ...base,
    reportingPeriod: normalizeReportingPeriod(base.reportingPeriod),
    businessDescription:
      typeof base.businessDescription === 'string' ? base.businessDescription.trim() : '',
    expectedDocumentRules: sanitizeExpectedDocumentRules(base.expectedDocumentRules),
    onboardingStep:
      typeof base.onboardingStep === 'string' && base.onboardingStep.trim()
        ? base.onboardingStep.trim()
        : 'profile',
    primaryUseCase:
      typeof base.primaryUseCase === 'string' && base.primaryUseCase.trim()
        ? base.primaryUseCase.trim()
        : 'freelancer_services',
    industryTemplate:
      typeof base.industryTemplate === 'string' && base.industryTemplate.trim()
        ? base.industryTemplate.trim()
        : 'general_service',
    businessType,
    isEsekZair: businessType === 'esek_zair',
    vatFilingFrequency,
    annualTurnoverEstimate:
      base.annualTurnoverEstimate === null || base.annualTurnoverEstimate === undefined || base.annualTurnoverEstimate === ''
        ? null
        : Number(base.annualTurnoverEstimate),
    accountantName:
      typeof base.accountantName === 'string' ? base.accountantName.trim() : '',
    accountantEmail:
      typeof base.accountantEmail === 'string' ? base.accountantEmail.trim() : '',
    accountantPackageCadence: normalizeAccountantPackageCadence(base.accountantPackageCadence),
    deadlineAlertsEnabled: typeof base.deadlineAlertsEnabled === 'boolean' ? base.deadlineAlertsEnabled : true,
    invoiceRemindersEnabled: typeof base.invoiceRemindersEnabled === 'boolean' ? base.invoiceRemindersEnabled : true,
    utilityBillTrackingEnabled:
      typeof base.utilityBillTrackingEnabled === 'boolean' ? base.utilityBillTrackingEnabled : true,
    senders: normalizeSenders(base.senders),
    knownIncomeEmails: normalizeEmailList(base.knownIncomeEmails),
    knownExpenseEmails: normalizeEmailList(base.knownExpenseEmails),
  } satisfies NormalizedSettingsRecord;
}

export function normalizeSettingsPayload(payload: unknown): SettingsRecord {
  const input =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? ({ ...payload } as SettingsRecord)
      : {};

  if ('businessDescription' in input) {
    input.businessDescription =
      typeof input.businessDescription === 'string' ? input.businessDescription.trim() : '';
  }

  if ('expectedDocumentRules' in input) {
    input.expectedDocumentRules = serializeExpectedDocumentRules(
      sanitizeExpectedDocumentRules(input.expectedDocumentRules),
    );
  }

  if ('senders' in input) {
    input.senders = normalizeSenders(input.senders);
  }

  if ('knownIncomeEmails' in input) {
    input.knownIncomeEmails = normalizeEmailList(input.knownIncomeEmails);
  }

  if ('knownExpenseEmails' in input) {
    input.knownExpenseEmails = normalizeEmailList(input.knownExpenseEmails);
  }

  if ('reportingPeriod' in input) {
    input.reportingPeriod = normalizeReportingPeriod(input.reportingPeriod);
  }

  if ('businessType' in input || 'isEsekZair' in input) {
    const businessType = normalizeFreelancerBusinessType(input.businessType, input.isEsekZair);
    input.businessType = businessType;
    input.isEsekZair = businessType === 'esek_zair';
  }

  if ('vatFilingFrequency' in input) {
    const businessType = normalizeFreelancerBusinessType(input.businessType, input.isEsekZair);
    input.vatFilingFrequency = normalizeVatFilingFrequency(input.vatFilingFrequency, businessType);
    input.reportingPeriod =
      input.vatFilingFrequency === 'detailed' ? 'monthly' : input.vatFilingFrequency;
  }

  if ('reportingFrequency' in input) {
    input.reportingFrequency = normalizeReportingFrequency(input.reportingFrequency);
  }

  if ('autoScanEnabled' in input) {
    input.autoScanEnabled = Boolean(input.autoScanEnabled);
  }

  if ('autoReportEnabled' in input) {
    input.autoReportEnabled = Boolean(input.autoReportEnabled);
  }

  if ('autoImportEnabled' in input) {
    input.autoImportEnabled = Boolean(input.autoImportEnabled);
  }

  if ('reviewRemindersEnabled' in input) {
    input.reviewRemindersEnabled = Boolean(input.reviewRemindersEnabled);
  }

  if ('monthlyCloseEnabled' in input) {
    input.monthlyCloseEnabled = Boolean(input.monthlyCloseEnabled);
  }

  if ('notificationChannel' in input) {
    const c = input.notificationChannel;
    input.notificationChannel = c === 'email' || c === 'both' ? c : 'in_app';
  }

  if ('quietHours' in input) {
    const q = input.quietHours as { start?: unknown; end?: unknown } | undefined;
    const start = Number(q?.start);
    const end = Number(q?.end);
    input.quietHours = {
      start: Number.isFinite(start) ? Math.max(0, Math.min(23, Math.round(start))) : 22,
      end: Number.isFinite(end) ? Math.max(0, Math.min(23, Math.round(end))) : 7,
    };
  }

  if ('autoApprovalEnabled' in input) {
    input.autoApprovalEnabled = Boolean(input.autoApprovalEnabled);
  }

  if ('autoApprovalThreshold' in input) {
    const parsed = Number(input.autoApprovalThreshold);
    input.autoApprovalThreshold =
      Number.isFinite(parsed) && parsed >= 50 && parsed <= 100 ? Math.round(parsed) : 90;
  }

  if ('alertsEnabled' in input) {
    input.alertsEnabled = Boolean(input.alertsEnabled);
  }

  if ('incomeTaxRate' in input) {
    const parsed = Number(input.incomeTaxRate);
    input.incomeTaxRate = Number.isFinite(parsed) ? parsed : null;
  }

  if ('annualTurnoverEstimate' in input) {
    const parsed = Number(input.annualTurnoverEstimate);
    input.annualTurnoverEstimate = Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }

  if ('accountantPackageCadence' in input) {
    input.accountantPackageCadence = normalizeAccountantPackageCadence(input.accountantPackageCadence);
  }

  for (const key of ['deadlineAlertsEnabled', 'invoiceRemindersEnabled', 'utilityBillTrackingEnabled']) {
    if (key in input) input[key] = Boolean(input[key]);
  }

  for (const key of [
    'businessName',
    'taxId',
    'driveFolderId',
    'spreadsheetId',
    'accountantEmail',
    'userName',
    'userNameHebrew',
    'ownerTaxId',
    'onboardingStep',
    'primaryUseCase',
    'industryTemplate',
    'accountantName',
  ]) {
    if (key in input) input[key] = trimString(input[key]);
  }

  if ('onboardingCompletedAt' in input) {
    const value = input.onboardingCompletedAt;
    input.onboardingCompletedAt =
      typeof value === 'string' && value.trim()
        ? new Date(value)
        : value instanceof Date
          ? value
          : null;
  }

  return input;
}
