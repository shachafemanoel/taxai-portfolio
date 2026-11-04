"use client";

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, ExternalLink, Loader2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type ProductState = {
  onboardingState: {
    step: string;
    completed: boolean;
  };
  activationChecklist: Array<{ id: string; completed: boolean }>;
  documentSummary: {
    totalDocuments: number;
  };
  reviewQueue: {
    total: number;
  };
};

const STEPS = ['profile', 'sources', 'review'] as const;
type StepId = (typeof STEPS)[number];

export function OnboardingWizard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [productState, setProductState] = useState<ProductState | null>(null);
  const [form, setForm] = useState({
    businessName: '',
    userName: '',
    businessType: 'osek_morsheh',
    taxId: '',
    businessDescription: '',
    accountantEmail: '',
    industryTemplate: 'general_service',
    primaryUseCase: 'freelancer_services',
    onboardingStep: 'profile',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [settingsRes, stateRes] = await Promise.all([
        fetch('/api/settings'),
        fetch('/api/product/state'),
      ]);
      // /api/settings returns the unified envelope { success, data, error }.
      const settings = (await settingsRes.json()).data ?? {};
      const state = await stateRes.json();
      setForm((current) => ({
        ...current,
        businessName: settings.businessName || '',
        userName: settings.userName || '',
        businessType: settings.businessType || 'osek_morsheh',
        taxId: settings.taxId || '',
        businessDescription: settings.businessDescription || '',
        accountantEmail: settings.accountantEmail || '',
        industryTemplate: settings.industryTemplate || 'general_service',
        primaryUseCase: settings.primaryUseCase || 'freelancer_services',
        onboardingStep: settings.onboardingStep || 'profile',
      }));
      setProductState(state);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const currentStep = (STEPS.includes(form.onboardingStep as StepId) ? form.onboardingStep : 'profile') as StepId;
  const currentIndex = STEPS.indexOf(currentStep);

  const save = async (patch: Record<string, unknown>) => {
    setSaving(true);
    try {
      const body = {
        ...form,
        ...patch,
      };
      await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setForm((current) => ({ ...current, ...patch }));
      await load();
    } finally {
      setSaving(false);
    }
  };

  const goToStep = async (step: StepId) => {
    await save({ onboardingStep: step });
  };

  const next = async () => {
    const nextStep = STEPS[Math.min(currentIndex + 1, STEPS.length - 1)];
    await goToStep(nextStep);
  };

  const complete = async () => {
    await save({
      onboardingStep: 'review',
      onboardingCompletedAt: new Date().toISOString(),
      autoScanEnabled: true,
      autoReportEnabled: true,
      autoApprovalEnabled: true,
    });
    router.push('/dashboard');
    router.refresh();
  };

  if (loading || !productState) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-12 text-white">
      <div className="mx-auto max-w-6xl space-y-8">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="inline-flex items-center rounded-full border border-blue-500/20 bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-300">
              Onboarding
            </div>
            <h1 className="mt-3 text-4xl font-bold">בוא נסגור את ההטמעה הראשונית</h1>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-400">
              המטרה היא להגיע מהר לייבוא ראשון, בדיקה ראשונה ושיתוף ראשון לרו״ח.
            </p>
          </div>
          <Button asChild variant="outline" className="rounded-xl border-white/10 bg-white/5 text-white hover:bg-white/10">
            <Link href="/dashboard">דלג לדשבורד</Link>
          </Button>
        </div>

        <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
          <Card className="glass border-none shadow-2xl">
            <CardContent className="p-4">
              <div className="space-y-2">
                {STEPS.map((step, index) => {
                  const active = step === currentStep;
                  const done = index < currentIndex || productState.activationChecklist[index]?.completed;
                  const labels: Record<StepId, string> = {
                    profile: 'פרופיל עסק',
                    sources: 'הגדרת אוטומציה',
                    review: 'בדיקה וסיום',
                  };

                  return (
                    <button
                      key={step}
                      onClick={() => void goToStep(step)}
                      className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-right transition-colors ${
                        active ? 'bg-blue-600 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                        done ? 'bg-emerald-500 text-white' : active ? 'bg-white/20 text-white' : 'bg-white/10 text-slate-400'
                      }`}>
                        {done ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                      </div>
                      <span className="text-sm font-semibold">{labels[step]}</span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card className="glass border-none shadow-2xl">
            <CardContent className="p-8">
              {currentStep === 'profile' && (
                <div className="space-y-6">
                  <SectionTitle title="פרופיל העסק" description="נשתמש בפרטים האלה כדי להתאים classification, דיווחים והתראות." />
                  <div className="grid gap-4 md:grid-cols-2">
                    <Field label="שם העסק">
                      <Input value={form.businessName} onChange={(e) => setForm((current) => ({ ...current, businessName: e.target.value }))} />
                    </Field>
                    <Field label="שם בעל העסק">
                      <Input value={form.userName} onChange={(e) => setForm((current) => ({ ...current, userName: e.target.value }))} />
                    </Field>
                    <Field label="סוג עסק">
                      <Select value={form.businessType} onValueChange={(value) => setForm((current) => ({ ...current, businessType: value }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="osek_morsheh">עוסק מורשה</SelectItem>
                          <SelectItem value="osek_patur">עוסק פטור</SelectItem>
                          <SelectItem value="chevra">חברה</SelectItem>
                          <SelectItem value="amuta">עמותה</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label='ח.פ / ע.מ'>
                      <Input value={form.taxId} onChange={(e) => setForm((current) => ({ ...current, taxId: e.target.value }))} />
                    </Field>
                  </div>
                  <Field label="תיאור קצר של הפעילות">
                    <Textarea value={form.businessDescription} onChange={(e) => setForm((current) => ({ ...current, businessDescription: e.target.value }))} className="min-h-[120px]" />
                  </Field>
                </div>
              )}

              {currentStep === 'sources' && (
                <div className="space-y-6">
                  <SectionTitle title="הגדרת אוטומציה" description="המערכת תסרוק אוטומטית מידי שבוע את המייל, תסווג הוצאות, ותעביר מסמכים לא ברורים לתור הבדיקה." />
                  <div className="grid gap-4 md:grid-cols-3">
                    <SourceCard title="Gmail Automation" description="חיבור המייל לייבוא וסריקה אוטומטית שבועית." href="/dashboard?tab=import" />
                    <SourceCard title="Google Drive" description="ייבוא מסמכים מתוך תיקיית העבודה שלך." href="/vat" />
                    <div className="rounded-3xl border border-white/10 bg-white/5 p-5">
                      <p className="text-base font-semibold text-white">רו״ח</p>
                      <p className="mt-2 text-sm leading-6 text-slate-400">הגדרת איש קשר למשלוח ושיתוף דוחות.</p>
                      <div className="mt-4">
                        <Label className="mb-2 block">אימייל רו״ח</Label>
                        <Input value={form.accountantEmail} onChange={(e) => setForm((current) => ({ ...current, accountantEmail: e.target.value }))} placeholder="accountant@example.com" />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {currentStep === 'review' && (
                <div className="space-y-6">
                  <SectionTitle title="בדיקה וסיום" description="אשר או תקן פריטים כדי לסגור את ההטמעה הראשונית." />
                  <div className="grid gap-4 md:grid-cols-2">
                    <ActionCard title="פתח תור בדיקה" description={`כרגע ממתינים ${productState.reviewQueue.total} פריטים לבדיקה.`} href="/dashboard?tab=review" />
                    <ActionCard title="חזור למסמכים חסרים" description="אישור כללים חוזרים והשלמת פערים שזוהו." href="/dashboard" />
                  </div>
                  <div className="rounded-3xl border border-emerald-500/20 bg-emerald-500/10 p-5 text-sm text-emerald-200">
                    אחרי שתלחץ על סיום, הכניסה הבאה תוביל ישר לדשבורד במקום ל-onboarding.
                  </div>
                </div>
              )}

              <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6">
                <Button
                  variant="outline"
                  className="rounded-xl border-white/10 bg-white/5 text-white hover:bg-white/10"
                  disabled={currentIndex === 0 || saving}
                  onClick={() => void goToStep(STEPS[Math.max(0, currentIndex - 1)])}
                >
                  <ArrowRight className="ml-2 h-4 w-4" />
                  הקודם
                </Button>

                <div className="flex gap-3">
                  <Button
                    className="rounded-xl bg-blue-600 hover:bg-blue-500"
                    disabled={saving}
                    onClick={() =>
                      void save({ onboardingStep: currentStep })
                    }
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'שמור התקדמות'}
                  </Button>

                  {currentStep === 'review' ? (
                    <Button className="rounded-xl bg-emerald-600 hover:bg-emerald-500" disabled={saving} onClick={() => void complete()}>
                      סיים והיכנס לדשבורד
                    </Button>
                  ) : (
                    <Button className="rounded-xl bg-white text-slate-950 hover:bg-slate-100" disabled={saving} onClick={() => void next()}>
                      הבא
                      <ArrowLeft className="mr-2 h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}

function SectionTitle({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h2 className="text-2xl font-bold text-white">{title}</h2>
      <p className="mt-2 text-sm leading-7 text-slate-400">{description}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function SourceCard({ title, description, href }: { title: string; description: string; href: string }) {
  return (
    <Link href={href} className="rounded-3xl border border-white/10 bg-white/5 p-5 transition-colors hover:bg-white/10">
      <p className="text-base font-semibold text-white">{title}</p>
      <p className="mt-2 text-sm leading-6 text-slate-400">{description}</p>
      <div className="mt-4 inline-flex items-center text-sm font-semibold text-blue-300">
        פתח
        <ExternalLink className="mr-2 h-4 w-4" />
      </div>
    </Link>
  );
}

function ActionCard({ title, description, href }: { title: string; description: string; href: string }) {
  return (
    <Link href={href} className="rounded-3xl border border-blue-500/20 bg-blue-500/10 p-5 transition-colors hover:bg-blue-500/20">
      <p className="text-base font-semibold text-white">{title}</p>
      <p className="mt-2 text-sm leading-6 text-blue-100/80">{description}</p>
      <div className="mt-4 inline-flex items-center text-sm font-semibold text-white">
        עבור למסך
        <ExternalLink className="mr-2 h-4 w-4" />
      </div>
    </Link>
  );
}
