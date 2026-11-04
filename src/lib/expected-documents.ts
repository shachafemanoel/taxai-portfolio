import { categoryLabelHe } from '@/lib/israeli-invoice-display';
import { getMonthlySubWindows, getWeeklySubWindows } from '@/lib/reporting/windows';

export type ExpectedDocumentRuleStatus = 'suggested' | 'active' | 'dismissed';
export type ExpectedDocumentRuleSource = 'manual' | 'history' | 'ai';
export type ExpectedDocumentRuleSide = 'income' | 'expense';
export type ExpectedDocumentRuleCadence = 'monthly' | 'weekly';

export interface ExpectedDocumentRule {
  id: string;
  status: ExpectedDocumentRuleStatus;
  source: ExpectedDocumentRuleSource;
  side: ExpectedDocumentRuleSide;
  cadence: ExpectedDocumentRuleCadence;
  label: string;
  matchers: {
    senderNames?: string[];
    senderEmails?: string[];
    categories?: string[];
    keywords?: string[];
  };
  expectedCount?: number;
  confidence?: number;
  notes?: string;
}

export interface ReportingWindowMetaLike {
  normalizedPeriod: string;
  label: string;
}

export interface MissingDocumentAlert {
  id: string;
  ruleId: string;
  side: ExpectedDocumentRuleSide;
  cadence: ExpectedDocumentRuleCadence;
  label: string;
  windowKey: string;
  windowLabel: string;
  reportingPeriod: string;
  expectedCount: number;
  actualCount: number;
  message: string;
}

export interface RuleAwareTransaction {
  date: Date | string;
  senderName?: string | null;
  senderEmail?: string | null;
  description?: string | null;
  category?: string | null;
}

function normalizeString(value: string | null | undefined) {
  return String(value || '').trim().toLowerCase();
}

function uniq(values: Array<string | null | undefined>) {
  return Array.from(new Set(values.map((value) => normalizeString(value)).filter(Boolean)));
}

function containsAny(haystack: string, needles: string[]) {
  return needles.some((needle) => haystack.includes(needle));
}

export function sanitizeExpectedDocumentRules(raw: unknown): ExpectedDocumentRule[] {
  if (!Array.isArray(raw)) return [];

  return raw
    .map((item, index) => {
      if (!item || typeof item !== 'object') return null;
      const source = item as Record<string, unknown>;
      const side = source.side === 'income' ? 'income' : source.side === 'expense' ? 'expense' : null;
      const cadence = source.cadence === 'weekly' ? 'weekly' : source.cadence === 'monthly' ? 'monthly' : null;
      const status =
        source.status === 'active' || source.status === 'dismissed' || source.status === 'suggested'
          ? source.status
          : 'suggested';
      const label = typeof source.label === 'string' ? source.label.trim() : '';
      if (!side || !cadence || !label) return null;

      const matchersRaw =
        source.matchers && typeof source.matchers === 'object'
          ? (source.matchers as Record<string, unknown>)
          : {};

      return {
        id: typeof source.id === 'string' && source.id.trim() ? source.id.trim() : `rule-${index + 1}`,
        status,
        source:
          source.source === 'manual' || source.source === 'ai' || source.source === 'history'
            ? source.source
            : 'manual',
        side,
        cadence,
        label,
        matchers: {
          senderNames: uniq(Array.isArray(matchersRaw.senderNames) ? (matchersRaw.senderNames as string[]) : []),
          senderEmails: uniq(Array.isArray(matchersRaw.senderEmails) ? (matchersRaw.senderEmails as string[]) : []),
          categories: uniq(Array.isArray(matchersRaw.categories) ? (matchersRaw.categories as string[]) : []),
          keywords: uniq(Array.isArray(matchersRaw.keywords) ? (matchersRaw.keywords as string[]) : []),
        },
        expectedCount:
          typeof source.expectedCount === 'number' && source.expectedCount > 0
            ? Math.round(source.expectedCount)
            : 1,
        confidence: typeof source.confidence === 'number' ? source.confidence : undefined,
        notes: typeof source.notes === 'string' ? source.notes.trim() : undefined,
      } satisfies ExpectedDocumentRule;
    })
    .filter(Boolean) as ExpectedDocumentRule[];
}

export function serializeExpectedDocumentRules(rules: ExpectedDocumentRule[]) {
  return rules.map((rule) => ({
    ...rule,
    expectedCount: rule.expectedCount ?? 1,
    matchers: {
      senderNames: uniq(rule.matchers.senderNames || []),
      senderEmails: uniq(rule.matchers.senderEmails || []),
      categories: uniq(rule.matchers.categories || []),
      keywords: uniq(rule.matchers.keywords || []),
    },
  }));
}

function toDate(value: Date | string) {
  return value instanceof Date ? value : new Date(value);
}

function matchesRule(rule: ExpectedDocumentRule, tx: RuleAwareTransaction) {
  const senderName = normalizeString(tx.senderName || tx.description);
  const senderEmail = normalizeString(tx.senderEmail);
  const category = normalizeString(tx.category);
  const blob = [senderName, senderEmail, category].filter(Boolean).join(' ');
  const categories = uniq(rule.matchers.categories || []);
  const senderNames = uniq(rule.matchers.senderNames || []);
  const senderEmails = uniq(rule.matchers.senderEmails || []);
  const keywords = uniq(rule.matchers.keywords || []);

  if (!categories.length && !senderNames.length && !senderEmails.length && !keywords.length) {
    return false;
  }

  return (
    (categories.length > 0 && categories.includes(category)) ||
    (senderNames.length > 0 && containsAny(senderName, senderNames)) ||
    (senderEmails.length > 0 && senderEmails.includes(senderEmail)) ||
    (keywords.length > 0 && containsAny(blob, keywords))
  );
}

export function evaluateMissingDocumentAlerts(input: {
  reportingWindow: ReportingWindowMetaLike;
  rules: ExpectedDocumentRule[];
  invoices: RuleAwareTransaction[];
  expenses: RuleAwareTransaction[];
  now?: Date;
}) {
  const now = input.now || new Date();
  const alerts: MissingDocumentAlert[] = [];

  for (const rule of input.rules.filter((item) => item.status === 'active')) {
    const windows =
      rule.cadence === 'weekly'
        ? getWeeklySubWindows(input.reportingWindow.normalizedPeriod)
        : getMonthlySubWindows(input.reportingWindow.normalizedPeriod);

    const transactions = rule.side === 'income' ? input.invoices : input.expenses;

    for (const window of windows) {
      if (window.endExclusive > now) continue;
      const actualCount = transactions.filter((tx) => {
        const date = toDate(tx.date);
        return date >= window.start && date < window.endExclusive && matchesRule(rule, tx);
      }).length;

      const expectedCount = rule.expectedCount ?? 1;
      if (actualCount >= expectedCount) continue;

      alerts.push({
        id: `${rule.id}:${window.key}`,
        ruleId: rule.id,
        side: rule.side,
        cadence: rule.cadence,
        label: rule.label,
        windowKey: window.key,
        windowLabel: window.label,
        reportingPeriod: input.reportingWindow.normalizedPeriod,
        expectedCount,
        actualCount,
        message:
          rule.side === 'expense'
            ? `חסרה הוצאה צפויה "${rule.label}" עבור ${window.label}`
            : `חסרה הכנסה צפויה "${rule.label}" עבור ${window.label}`,
      });
    }
  }

  return alerts;
}

function makeRuleId(prefix: string, key: string) {
  return `${prefix}-${key.replace(/[^a-z0-9-]/gi, '-').toLowerCase()}`;
}

export function suggestExpectedDocumentRules(input: {
  businessDescription?: string | null;
  invoices: Array<RuleAwareTransaction & { senderName?: string | null; senderEmail?: string | null }>;
  expenses: Array<RuleAwareTransaction & { description?: string | null; senderEmail?: string | null }>;
  existingRules: ExpectedDocumentRule[];
  lookbackMonths?: number;
}) {
  const existingKeys = new Set(
    input.existingRules.map((rule) => `${rule.side}:${rule.cadence}:${normalizeString(rule.label)}`),
  );
  const suggestions: ExpectedDocumentRule[] = [];

  const incomeBySender = new Map<
    string,
    { label: string; senderName: string; senderEmail: string; weeks: Set<string>; months: Set<string>; total: number }
  >();
  for (const inv of input.invoices) {
    const senderEmail = normalizeString(inv.senderEmail);
    const senderName = normalizeString(inv.senderName);
    const key = senderEmail || senderName;
    if (!key) continue;
    const date = toDate(inv.date);
    const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const week = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate() - date.getDay()).padStart(2, '0')}`;
    const current = incomeBySender.get(key) || {
      label: inv.senderName || inv.senderEmail || key,
      senderName,
      senderEmail,
      weeks: new Set<string>(),
      months: new Set<string>(),
      total: 0,
    };
    current.weeks.add(week);
    current.months.add(month);
    current.total++;
    incomeBySender.set(key, current);
  }

  for (const value of incomeBySender.values()) {
    const cadence = value.weeks.size >= 4 ? 'weekly' : value.months.size >= 2 ? 'monthly' : null;
    if (!cadence) continue;
    const key = `income:${cadence}:${normalizeString(value.label)}`;
    if (existingKeys.has(key)) continue;
    const confidence = cadence === 'weekly' ? 0.85 : 0.7;
    suggestions.push({
      id: makeRuleId('income', value.label),
      status: confidence >= 0.8 ? 'active' : 'suggested',
      source: 'history',
      side: 'income',
      cadence,
      label: value.label,
      matchers: {
        senderNames: value.senderName ? [value.senderName] : [],
        senderEmails: value.senderEmail ? [value.senderEmail] : [],
      },
      expectedCount: 1,
      confidence,
      notes: cadence === 'weekly' ? 'זוהה שולח קבוע ברמה שבועית' : 'זוהה שולח קבוע ברמה חודשית',
    });
  }

  const expensesByCategory = new Map<string, { category: string; months: Set<string>; total: number }>();
  const expensesBySender = new Map<string, { label: string; senderEmail: string; months: Set<string>; total: number }>();

  for (const exp of input.expenses) {
    const date = toDate(exp.date);
    const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const category = normalizeString(exp.category);
    const senderEmail = normalizeString(exp.senderEmail);

    if (category) {
      const currentCategory = expensesByCategory.get(category) || {
        category,
        months: new Set<string>(),
        total: 0,
      };
      currentCategory.months.add(month);
      currentCategory.total++;
      expensesByCategory.set(category, currentCategory);
    }

    if (senderEmail) {
      const currentSender = expensesBySender.get(senderEmail) || {
        label: exp.description || senderEmail,
        senderEmail,
        months: new Set<string>(),
        total: 0,
      };
      currentSender.months.add(month);
      currentSender.total++;
      expensesBySender.set(senderEmail, currentSender);
    }
  }

  for (const value of expensesByCategory.values()) {
    if (value.months.size < 2) continue;
    const label = categoryLabelHe(value.category) || value.category;
    const key = `expense:monthly:${normalizeString(label)}`;
    if (existingKeys.has(key)) continue;
    const confidence = value.category === 'fuel' ? 0.95 : 0.7;
    suggestions.push({
      id: makeRuleId('expense-category', value.category),
      status: confidence >= 0.8 ? 'active' : 'suggested',
      source: 'history',
      side: 'expense',
      cadence: 'monthly',
      label,
      matchers: { categories: [value.category] },
      expectedCount: 1,
      confidence,
      notes: 'זוהתה קטגוריית הוצאה שחוזרת על עצמה במספר חודשים',
    });
  }

  for (const value of expensesBySender.values()) {
    if (value.months.size < 2) continue;
    const key = `expense:monthly:${normalizeString(value.label)}`;
    if (existingKeys.has(key)) continue;
    const confidence = 0.65;
    suggestions.push({
      id: makeRuleId('expense-sender', value.label),
      status: confidence >= 0.8 ? 'active' : 'suggested',
      source: 'history',
      side: 'expense',
      cadence: 'monthly',
      label: value.label,
      matchers: { senderEmails: [value.senderEmail] },
      expectedCount: 1,
      confidence,
      notes: 'זוהה ספק הוצאה שחוזר במספר חודשים',
    });
  }

  const businessText = normalizeString(input.businessDescription);
  if (businessText.includes('משלוח') || businessText.includes('delivery')) {
    const deliveryKey = 'expense:monthly:דלק';
    if (!existingKeys.has(deliveryKey) && !suggestions.some((rule) => normalizeString(rule.label) === 'דלק')) {
      suggestions.push({
        id: 'expense-fuel-business-profile',
        status: 'active',
        source: 'ai',
        side: 'expense',
        cadence: 'monthly',
        label: 'דלק',
        matchers: { categories: ['fuel'], keywords: ['דלק', 'תדלוק', 'fuel'] },
        expectedCount: 1,
        confidence: 0.8,
        notes: 'הוצע לפי תיאור עסקי של משלוחים/תחבורה',
      });
    }
  }

  return suggestions
    .sort((a, b) => (b.confidence || 0) - (a.confidence || 0))
    .slice(0, 12);
}
