import Link from 'next/link';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';
import { Button } from '@/components/ui/button';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { getSettingsFirebase } from '@/lib/firebase/app-data';
import { normalizeSettingsRecord } from '@/lib/settings/normalize';

export default async function RootPage() {
  const user = await getSessionUserOrNull();

  if (user?.id) {
    const settings = normalizeSettingsRecord(
      (await getSettingsFirebase(user.id)) as Record<string, unknown> | null,
    );

    redirect(settings.onboardingCompletedAt ? '/dashboard' : '/onboarding');
  }

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center px-6 py-20">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <section className="space-y-8">
            <div className="inline-flex items-center rounded-full border border-blue-500/20 bg-blue-500/10 px-4 py-1.5 text-xs font-semibold text-blue-300">
              Auto-Invoice AI לפרילנסרים שירותיים בישראל
            </div>
            <div className="space-y-4">
              <h1 className="max-w-3xl text-5xl font-bold tracking-tight">
                מנהלים הוצאות, הכנסות ומע״מ אוטומטית בלי להפוך לחשבונאים.
              </h1>
              <p className="max-w-2xl text-lg leading-8 text-slate-300">
                איסוף מסמכים מ-Gmail ומהעלאות ידניות, תור בדיקה למסמכים שדורשים תשומת לב, וזיהוי מסמכים חסרים לפני שליחת דוח לרו״ח.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button asChild className="h-12 rounded-xl bg-blue-600 px-6 text-base hover:bg-blue-500">
                <Link href="/dashboard">התחל עכשיו</Link>
              </Button>
              <Button asChild variant="outline" className="h-12 rounded-xl border-white/10 bg-white/5 px-6 text-base text-white hover:bg-white/10">
                <Link href="/vat">ראה מרכז מע״מ</Link>
              </Button>
            </div>
          </section>

          <section className="grid gap-4">
            {[
              ['ייבוא חכם', 'חיבור Gmail או העלאה ידנית של מסמכים בתקופה אחת.'],
              ['תור בדיקה', 'אישור ותיקון של רשומות בעייתיות במקום אחד.'],
              ['מסמכים חסרים', 'זיהוי חוסרים קבועים לפי העסק שלך והיסטוריית הפעילות.'],
              ['מוכן לרו״ח', 'שיתוף ושליחת דוחות בלחיצה אחת עם קישור מאובטח.'],
            ].map(([title, description]) => (
              <div key={title} className="rounded-3xl border border-white/10 bg-white/5 p-5">
                <h2 className="text-lg font-semibold">{title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-400">{description}</p>
              </div>
            ))}
          </section>
        </div>
      </div>
    </main>
  );
}
