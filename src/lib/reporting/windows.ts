import type { ReportingPeriod } from '@/lib/vat/types';
import { getBimonthlyPeriod } from '@/lib/vat/calculator';

export interface ReportingWindowMeta {
  requestedPeriod: string | null;
  normalizedPeriod: string;
  reportingPeriod: ReportingPeriod;
  label: string;
  months: string[];
}

export interface ReportingSubWindow {
  key: string;
  label: string;
  start: Date;
  endExclusive: Date;
}

const HE_MONTHS = [
  'ינואר',
  'פברואר',
  'מרץ',
  'אפריל',
  'מאי',
  'יוני',
  'יולי',
  'אוגוסט',
  'ספטמבר',
  'אוקטובר',
  'נובמבר',
  'דצמבר',
];

function pad2(value: number) {
  return String(value).padStart(2, '0');
}

function makeLocalDate(year: number, monthIndex: number, day: number) {
  return new Date(year, monthIndex, day, 12, 0, 0, 0);
}

function startOfMonth(date: Date) {
  return makeLocalDate(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, delta: number) {
  return makeLocalDate(date.getFullYear(), date.getMonth() + delta, 1);
}

function monthKey(year: number, month: number) {
  return `${year}-${pad2(month)}`;
}

export function isMonthlyPeriodString(period: string) {
  return /^\d{4}-\d{2}$/.test(period);
}

export function isBimonthlyPeriodString(period: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(period);
}

export function getCurrentReportingWindow(reportingPeriod: ReportingPeriod, now = new Date()) {
  if (reportingPeriod === 'monthly') {
    return monthKey(now.getFullYear(), now.getMonth() + 1);
  }
  if (reportingPeriod === 'annual') {
    return String(now.getFullYear());
  }
  return getBimonthlyPeriod(now);
}

export function normalizePeriodToReportingWindow(
  period: string | null | undefined,
  reportingPeriod: ReportingPeriod,
  now = new Date(),
) {
  const raw = period?.trim();
  if (!raw) return getCurrentReportingWindow(reportingPeriod, now);

  if (reportingPeriod === 'monthly') {
    if (isBimonthlyPeriodString(raw)) {
      return raw.slice(0, 7);
    }
    if (/^\d{4}$/.test(raw)) {
      return `${raw}-01`;
    }
    return raw;
  }

  if (reportingPeriod === 'annual') {
    if (/^\d{4}$/.test(raw)) return raw;
    return raw.slice(0, 4);
  }

  if (isBimonthlyPeriodString(raw)) {
    return raw;
  }

  if (isMonthlyPeriodString(raw)) {
    const [year, month] = raw.split('-').map(Number);
    return getBimonthlyPeriod(makeLocalDate(year, month - 1, 1));
  }

  if (/^\d{4}$/.test(raw)) {
    return `${raw}-01-02`;
  }

  return raw;
}

export function getMonthsInReportingWindow(period: string): string[] {
  if (isBimonthlyPeriodString(period)) {
    const [year, startMonth, endMonth] = period.split('-').map(Number);
    return [monthKey(year, startMonth), monthKey(year, endMonth)];
  }

  if (isMonthlyPeriodString(period)) {
    return [period];
  }

  if (/^\d{4}$/.test(period)) {
    return Array.from({ length: 12 }, (_, index) => monthKey(Number(period), index + 1));
  }

  return [period];
}

export function shiftReportingWindow(
  period: string,
  reportingPeriod: ReportingPeriod,
  delta: number,
) {
  const normalized = normalizePeriodToReportingWindow(period, reportingPeriod);

  if (reportingPeriod === 'monthly') {
    const [year, month] = normalized.split('-').map(Number);
    const shifted = addMonths(makeLocalDate(year, month - 1, 1), delta);
    return monthKey(shifted.getFullYear(), shifted.getMonth() + 1);
  }

  if (reportingPeriod === 'annual') {
    return String(Number(normalized) + delta);
  }

  const [year, month] = normalized.split('-').map(Number);
  return getBimonthlyPeriod(addMonths(makeLocalDate(year, month - 1, 1), delta * 2));
}

export function formatReportingWindowLabel(period: string) {
  if (isBimonthlyPeriodString(period)) {
    const [year, startMonth, endMonth] = period.split('-').map(Number);
    return `${HE_MONTHS[startMonth - 1]}-${HE_MONTHS[endMonth - 1]} ${year}`;
  }

  if (isMonthlyPeriodString(period)) {
    const [year, month] = period.split('-').map(Number);
    return `${HE_MONTHS[month - 1]} ${year}`;
  }

  return period;
}

export function getDateRangeForReportingWindow(period: string) {
  if (isBimonthlyPeriodString(period)) {
    const [year, startMonth, endMonth] = period.split('-').map(Number);
    return {
      start: makeLocalDate(year, startMonth - 1, 1),
      endExclusive: makeLocalDate(year, endMonth, 1),
    };
  }

  if (isMonthlyPeriodString(period)) {
    const [year, month] = period.split('-').map(Number);
    return {
      start: makeLocalDate(year, month - 1, 1),
      endExclusive: makeLocalDate(year, month, 1),
    };
  }

  const year = Number(period);
  return {
    start: makeLocalDate(year, 0, 1),
    endExclusive: makeLocalDate(year + 1, 0, 1),
  };
}

export function getReportingWindowMeta(
  period: string | null | undefined,
  reportingPeriod: ReportingPeriod,
  now = new Date(),
): ReportingWindowMeta {
  const normalizedPeriod = normalizePeriodToReportingWindow(period, reportingPeriod, now);
  return {
    requestedPeriod: period ?? null,
    normalizedPeriod,
    reportingPeriod,
    label: formatReportingWindowLabel(normalizedPeriod),
    months: getMonthsInReportingWindow(normalizedPeriod),
  };
}

function startOfWeekSunday(date: Date) {
  const out = makeLocalDate(date.getFullYear(), date.getMonth(), date.getDate());
  out.setDate(out.getDate() - out.getDay());
  return out;
}

export function getWeeklySubWindows(period: string): ReportingSubWindow[] {
  const { start, endExclusive } = getDateRangeForReportingWindow(period);
  const windows: ReportingSubWindow[] = [];
  let cursor = startOfWeekSunday(start);

  while (cursor < endExclusive) {
    const next = makeLocalDate(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7);
    const isFullyContained = cursor >= start && next <= endExclusive;

    if (isFullyContained) {
      const startLabel = `${pad2(cursor.getDate())}/${pad2(cursor.getMonth() + 1)}`;
      const endDate = makeLocalDate(next.getFullYear(), next.getMonth(), next.getDate() - 1);
      const endLabel = `${pad2(endDate.getDate())}/${pad2(endDate.getMonth() + 1)}`;
      windows.push({
        key: `${monthKey(cursor.getFullYear(), cursor.getMonth() + 1)}-w${pad2(cursor.getDate())}`,
        label: `${startLabel}-${endLabel}`,
        start: cursor,
        endExclusive: next,
      });
    }

    cursor = next;
  }

  return windows;
}

export function getMonthlySubWindows(period: string): ReportingSubWindow[] {
  return getMonthsInReportingWindow(period).map((month) => {
    const [year, monthNum] = month.split('-').map(Number);
    return {
      key: month,
      label: formatReportingWindowLabel(month),
      start: makeLocalDate(year, monthNum - 1, 1),
      endExclusive: makeLocalDate(year, monthNum, 1),
    };
  });
}

export function toDateInputValue(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}
