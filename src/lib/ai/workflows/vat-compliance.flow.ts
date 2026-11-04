import { z } from 'genkit';
import { ai, GEMINI_FLASH } from '../genkit';
import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';

const MoneyLineSchema = z.object({
  id: z.string().optional(),
  amount: z.number(),
  vat: z.number(),
  totalAmount: z.number(),
  currency: z.string().optional().nullable(),
});

export type VatComplianceLine = z.infer<typeof MoneyLineSchema>;

/**
 * Deterministic batch step (visible in Genkit traces) before human/RA filing.
 */
export const vatComplianceNormalizeFlow = ai.defineFlow(
  {
    name: 'vatComplianceNormalize',
    inputSchema: z.object({
      lines: z.array(MoneyLineSchema),
      vatRate: z.number().optional().describe('Fraction e.g. 0.18'),
    }),
    outputSchema: z.object({
      lines: z.array(MoneyLineSchema),
      adjustedCount: z.number(),
    }),
  },
  async ({ lines, vatRate }) => {
    return ai.run('normalize-israeli-vat-batch', async () => {
      const rate = vatRate ?? 0.18;
      let adjustedCount = 0;
      const out = lines.map((line) => {
        const before = `${line.amount}|${line.vat}|${line.totalAmount}`;
        const n = normalizeIsraeliVatLine(
          {
            amount: line.amount ?? 0,
            vat: line.vat ?? 0,
            totalAmount: line.totalAmount ?? 0,
            currency: line.currency,
          },
          rate,
        );
        const after = `${n.amount}|${n.vat}|${n.totalAmount}`;
        if (before !== after) adjustedCount++;
        return {
          ...line,
          amount: n.amount,
          vat: n.vat,
          totalAmount: n.totalAmount,
          currency: n.currency ?? line.currency ?? 'ILS',
        };
      });
      return { lines: out, adjustedCount };
    });
  },
);

const FilingChecklistSchema = z.object({
  readinessNotes: z.array(z.string()).describe('Hebrew: what to verify before מע״מ'),
  riskFlags: z.array(z.string()).describe('Hebrew: suspected data issues'),
});

export type VatFilingChecklist = z.infer<typeof FilingChecklistSchema>;

/** Second agent step: lightweight compliance hints (not legal advice). */
export const vatFilingPrepFlow = ai.defineFlow(
  {
    name: 'vatFilingPrep',
    inputSchema: z.object({
      period: z.string(),
      contextJson: z.string().describe('Compact JSON of normalized totals / row counts'),
    }),
    outputSchema: FilingChecklistSchema,
  },
  async (input) => {
    const { output } = await ai.generate({
      model: GEMINI_FLASH,
      prompt: `תקופת דיווח: ${input.period}

נתוני התקופה (JSON מסוכם):
${input.contextJson}

בדוק את הנתונים וספק:
- readinessNotes: 3–8 הערות קצרות לבדיקה לפני הגשת הדוח (מה לוודא, מה לבדוק)
- riskFlags: 0–6 דגלים אדומים — חריגות, חוסרים או נתונים חשודים שדורשים תשומת לב

החזר JSON בלבד לפי הסכימה.`,
      system: `אתה יועץ מע"מ ישראלי מנוסה. תפקידך לעזור לעצמאים ולבעלי עסקים
להתכונן לדיווח מע"מ תקופתי (טופס 874) — זה אינו ייעוץ משפטי מחייב.
ענה בעברית בלבד. היה מדויק, תמציתי ומעשי.

כללים קריטיים לבדיקה:
- שיעור מע"מ: 18% (מ-1 בינואר 2025). שיעור 17% שגוי ויגרור חישובים שגויים.
- דיווח דו-חודשי: בישראל מדווחים כל חודשיים (לא רבעוני). תקופות: ינואר-פברואר, מרץ-אפריל, מאי-יוני, יולי-אוגוסט, ספטמבר-אוקטובר, נובמבר-דצמבר.
- ניכוי מע"מ תשומות — כללים חשובים:
  • הוצאות רכב: ניתן לנכות 2/3 בלבד מהמע"מ (1/3 אינו מוכר — שימוש פרטי).
  • הוצאות אירוח ובידור: לא ניתן לנכות מע"מ כלל.
  • ניכוי רק מחשבוניות מס חוקיות עם מספר עוסק מורשה של הספק.
- מספר הקצאה (mispar haktzaa): נדרש לניכוי מע"מ על חשבוניות מעל סף:
  • מינואר 2026: חשבוניות מעל 10,000 ₪ — חובה מספר הקצאה.
  • מיוני 2026: הסף יורד ל-5,000 ₪.
  חשבוניות ללא מספר הקצאה נדחות על ידי רשות המסים.
- עוסק פטור: עסקים עם מחזור שנתי עד ~120,000 ₪ אינם גובים ואינם מדווחים מע"מ.
  אל תייצר דוח מע"מ עבור עוסק פטור.`,
      output: {
        schema: FilingChecklistSchema,
      },
      config: {
        temperature: 0.1,
      },
    });

    if (!output) {
      throw new Error('VAT prep failed to generate structured checklist');
    }

    return output as VatFilingChecklist;
  },
);
