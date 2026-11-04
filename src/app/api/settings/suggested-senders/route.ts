import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { listInvoicesFirebase, listExpensesFirebase } from '@/lib/firebase/app-data';

type Agg = { name: string; incomeCount: number; expenseCount: number };

function parseKnownList(raw: string | null): Set<string> {
  return new Set(
    (raw || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

function extractCleanEmail(raw: string): string | null {
  const email = raw.toLowerCase().trim();
  if (!email || !email.includes('@')) return null;
  const m = email.match(/<([^>]+)>/);
  return (m ? m[1] : email).toLowerCase().trim() || null;
}

function bump(map: Map<string, Agg>, email: string, name: string, side: 'income' | 'expense') {
  const existing = map.get(email);
  if (existing) {
    if (side === 'income') existing.incomeCount++;
    else existing.expenseCount++;
    if (name && name.length > existing.name.length) existing.name = name;
  } else {
    map.set(email, {
      name: name || email,
      incomeCount: side === 'income' ? 1 : 0,
      expenseCount: side === 'expense' ? 1 : 0,
    });
  }
}

export const GET = withTaxContextEnvelope(async (context, req) => {
  try {
    const user = { id: context.userId };

    const url = new URL(req.url);
    const knownIncome = parseKnownList(url.searchParams.get('knownIncome'));
    const knownExpense = parseKnownList(url.searchParams.get('knownExpense'));
    const legacyKnown = parseKnownList(url.searchParams.get('known'));
    for (const e of legacyKnown) knownIncome.add(e);

    const blocked = new Set([...knownIncome, ...knownExpense, user.id.toLowerCase()]);

    const emailCounts = new Map<string, Agg>();

    const now = new Date();
    const periods: string[] = [];
    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      periods.push(d.toISOString().slice(0, 7));
    }

    for (const period of periods) {
      const { invoices } = await listInvoicesFirebase(user.id, { period, page: 1, limit: 10000 });
      for (const inv of invoices as { senderEmail?: string; senderName?: string }[]) {
        const clean = extractCleanEmail(inv.senderEmail || '');
        if (!clean || blocked.has(clean)) continue;
        bump(emailCounts, clean, inv.senderName || clean, 'income');
      }

      const { expenses } = await listExpensesFirebase(user.id, { period, page: 1, limit: 10000 });
      for (const exp of expenses as { senderEmail?: string; description?: string }[]) {
        const clean = extractCleanEmail(String(exp.senderEmail || ''));
        if (!clean || blocked.has(clean)) continue;
        bump(emailCounts, clean, exp.description || clean, 'expense');
      }
    }

    const suggestions = Array.from(emailCounts.entries())
      .map(([email, v]) => ({
        email,
        name: v.name,
        count: v.incomeCount + v.expenseCount,
        incomeCount: v.incomeCount,
        expenseCount: v.expenseCount,
      }))
      .filter((s) => s.count >= 2)
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    return { suggestions };
  } catch (error) {
    // Suggestions are best-effort — return an empty list rather than an error.
    console.error('GET /api/settings/suggested-senders error:', error);
    return { suggestions: [] };
  }
});
