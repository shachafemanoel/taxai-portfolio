import { getSettingsFirebase } from '@/lib/firebase/app-data';

function parseEmailJson(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((x): x is string => typeof x === 'string')
    .map((e) => e.toLowerCase().trim())
    .filter(Boolean);
}

export async function loadKnownSenderEmailSets(userId: string): Promise<{
  knownIncomeEmails: Set<string>;
  knownExpenseEmails: Set<string>;
}> {
  let knownIncomeEmails = new Set<string>();
  let knownExpenseEmails = new Set<string>();

  try {
    const fb = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
    if (fb?.knownIncomeEmails) {
      knownIncomeEmails = new Set(parseEmailJson(fb.knownIncomeEmails));
    }
    if (fb?.knownExpenseEmails) {
      knownExpenseEmails = new Set(parseEmailJson(fb.knownExpenseEmails));
    }
  } catch {
    /* ignore */
  }

  return { knownIncomeEmails, knownExpenseEmails };
}
