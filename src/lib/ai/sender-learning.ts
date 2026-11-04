/**
 * Sender learning — stored in Firestore users/{userId}/regularSenders.
 */

import { getOpenAiApiKey } from '@/lib/env/server-app-hosting-env';
import OpenAI from 'openai';
import { ensurePrismaUser } from '@/lib/ensure-prisma-user';
import { getInvoicesFromFirebase, getExpensesFromFirebase, getSettingsFirebase } from '@/lib/firebase/app-data';
import {
  listRegularSendersActive,
  upsertRegularSenderByEmail,
} from '@/lib/firebase/firestore-repository';
import { namesLikelyMatch } from './upload-classification';

export interface LearnedSender {
  name: string;
  email: string;
  taxId?: string;
  senderType: 'income' | 'expense';
  occurrences: number;
  avgVatRate?: number;
  avgWithholdingRate?: number;
}

export interface LearningResult {
  incomeSendersLearned: number;
  expenseSendersLearned: number;
  fromGmail: number;
  total: number;
}

const MIN_OCCURRENCES = 2;

function normalizeSenderEmail(raw: string): string {
  if (!raw || !raw.includes('@')) return raw?.toLowerCase().trim() || '';
  const m = raw.toLowerCase().match(/<([^>]+)>/);
  return (m ? m[1] : raw).toLowerCase().trim();
}

function normalizeName(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/["״'"]/g, '');
}

export async function getLearnedSenderKind(
  userId: string,
  senderName: string,
  senderEmail?: string,
): Promise<'income' | 'expense' | null> {
  const senders = await listRegularSendersActive(userId);
  const emailNorm = senderEmail ? normalizeSenderEmail(senderEmail) : '';

  for (const s of senders) {
    if (emailNorm && s.email && normalizeSenderEmail(s.email) === emailNorm) {
      return s.senderType as 'income' | 'expense';
    }
    if (senderName && namesLikelyMatch(senderName, s.name)) {
      return s.senderType as 'income' | 'expense';
    }
  }
  return null;
}

export async function learnRegularSendersFromHistory(
  userId: string,
  profile?: { name?: string | null; email?: string | null },
): Promise<LearningResult> {
  await ensurePrismaUser(userId, profile);

  const [invoices, expenses] = await Promise.all([
    getInvoicesFromFirebase(userId, '').catch(() => [] as Record<string, unknown>[]),
    getExpensesFromFirebase(userId, '').catch(() => [] as Record<string, unknown>[]),
  ]);
  const incomeMap = buildSenderMap(invoices, 'senderName', 'senderEmail', 'senderTaxId', 'vat', 'totalAmount');
  const expenseMap = buildSenderMap(expenses, 'description', '', 'supplierTaxId', 'vat', 'totalAmount');
  const incomeLearned = await upsertSenders(userId, incomeMap, 'income');
  const expenseLearned = await upsertSenders(userId, expenseMap, 'expense');

  return {
    incomeSendersLearned: incomeLearned,
    expenseSendersLearned: expenseLearned,
    fromGmail: 0,
    total: incomeLearned + expenseLearned,
  };
}

type SenderAgg = {
  name: string;
  email: string;
  taxId?: string;
  count: number;
  totalVat: number;
  totalAmount: number;
  withholding: number[];
};

function buildSenderMap(
  records: Record<string, unknown>[],
  nameField: string,
  emailField: string,
  taxIdField: string,
  vatField: string,
  totalField: string,
): Map<string, SenderAgg> {
  const map = new Map<string, SenderAgg>();

  for (const r of records) {
    const name = String(r[nameField] || '').trim();
    if (!name || name.length < 2) continue;
    const key = normalizeName(name);
    if (!key) continue;

    const existing = map.get(key);
    const email = normalizeSenderEmail(String(r[emailField] || ''));
    const taxId = r[taxIdField] ? String(r[taxIdField]) : undefined;
    const vat = Number(r[vatField]) || 0;
    const total = Number(r[totalField]) || 0;

    if (existing) {
      existing.count++;
      existing.totalVat += vat;
      existing.totalAmount += total;
      if (!existing.email && email) existing.email = email;
      if (!existing.taxId && taxId) existing.taxId = taxId;
    } else {
      map.set(key, { name, email, taxId, count: 1, totalVat: vat, totalAmount: total, withholding: [] });
    }
  }
  return map;
}

async function upsertSenders(
  userId: string,
  map: Map<string, SenderAgg>,
  senderType: 'income' | 'expense',
): Promise<number> {
  let count = 0;
  for (const agg of map.values()) {
    if (agg.count < MIN_OCCURRENCES) continue;
    const avgVat = agg.totalAmount > 0 ? agg.totalVat / agg.totalAmount : 0.18;
    const emailForUpsert = agg.email || `${normalizeName(agg.name).replace(/\s+/g, '.')}@unknown`;

    await upsertRegularSenderByEmail(userId, emailForUpsert, {
      name: agg.name,
      email: emailForUpsert,
      senderType,
      taxId: agg.taxId ?? null,
      defaultVatRate: Math.round(avgVat * 100) / 100,
      withholdingTaxRate: 0,
      isActive: true,
      notes: `נלמד אוטומטית (${agg.count} הופעות)`,
    });
    count++;
  }
  return count;
}

export async function learnFromAccountantGmail(
  userId: string,
  accessToken?: string,
  profile?: { name?: string | null; email?: string | null },
): Promise<number> {
  await ensurePrismaUser(userId, profile);

  let accountantEmail: string | undefined;
  try {
    const s = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
    accountantEmail = s?.accountantEmail ? String(s.accountantEmail) : undefined;
  } catch {
    /* ignore */
  }

  if (!accountantEmail) return 0;

  try {
    const { getGmailClient, getGmailClientForUser } = await import('@/lib/gmail/client');
    const { listMessages, getMessageDetails } = await import('@/lib/gmail/client');
    const { extractGmailPlainText } = await import('@/lib/gmail/body-utils');

    const gmail = accessToken 
      ? getGmailClient(accessToken)
      : await getGmailClientForUser(userId).catch(() => null);

    if (!gmail) return 0;

    const query = `from:${accountantEmail} OR to:${accountantEmail}`;
    const messages = await listMessages(gmail, query, 30);
    if (messages.length === 0) return 0;

    const texts: string[] = [];
    for (const msg of messages.slice(0, 20)) {
      try {
        const details = await getMessageDetails(gmail, msg.id);
        const text = extractGmailPlainText(details);
        if (text.length > 50) texts.push(text.slice(0, 800));
      } catch {
        /* skip */
      }
    }
    if (texts.length === 0) return 0;

    const combined = texts.join('\n---\n').slice(0, 6000);
    const openai = new OpenAI({ apiKey: getOpenAiApiKey() || '' });

    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `אתה מנתח שיחות בין עצמאי ישראלי לרואה החשבון שלו.
זהה שמות חברות/לקוחות שמוזכרים בשיחות. עבור כל חברה קבע:
- income: החברה שולחת כסף לעצמאי (לקוח, מעסיק)
- expense: העצמאי משלם לחברה (ספק, נותן שירות)
החזר JSON בלבד: { "senders": [{"name": "...", "type": "income"|"expense"}] }
מקסימום 20 שולחים. אל תמציא — רק מה שמופיע בטקסט.`,
        },
        {
          role: 'user',
          content: `שיחות עם רואה החשבון:\n${combined}`,
        },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 800,
    });

    const raw = response.choices[0]?.message?.content || '{}';
    const parsed = JSON.parse(raw) as { senders?: Array<{ name: string; type: string }> };
    const senders = parsed.senders || [];
    if (senders.length === 0) return 0;

    let added = 0;
    for (const s of senders) {
      if (!s.name || s.name.length < 2) continue;
      const senderType = s.type === 'income' ? 'income' : 'expense';
      const emailKey = `${normalizeName(s.name).replace(/\s+/g, '.')}@gmail-learned`;
      await upsertRegularSenderByEmail(userId, emailKey, {
        name: s.name,
        email: emailKey,
        senderType,
        defaultVatRate: 0.18,
        withholdingTaxRate: 0,
        isActive: true,
        notes: 'נלמד משיחות עם רואה החשבון',
      });
      added++;
    }
    return added;
  } catch (err) {
    console.error('[sender-learning] Gmail learning error:', err);
    return 0;
  }
}

export async function verifyExpenseClassification(
  userId: string,
  senderName: string,
  senderEmail?: string,
): Promise<string | null> {
  const learned = await getLearnedSenderKind(userId, senderName, senderEmail);
  if (learned === 'income') {
    return `⚠ שם "${senderName}" זוהה בעבר כמקור הכנסה — בדוק שהמסמך אכן הוצאה`;
  }
  return null;
}
