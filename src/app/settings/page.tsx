"use client";

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, Loader2, Save, CheckCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/components/providers/FirebaseAuthProvider';
import { GmailIntegrationSection } from '@/components/settings/GmailIntegrationSection';

interface SettingsData {
  businessName?: string;
  taxId?: string;
  businessDescription?: string;
  accountantEmail?: string;
  reportingPeriod?: string;
  incomeTaxRate?: number | null;
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [settings, setSettings] = useState<SettingsData>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { router.push('/login'); return; }

    fetch('/api/settings', { credentials: 'same-origin' })
      .then((r) => r.json())
      // Route returns the unified envelope { success, data, error }.
      .then((envelope) => setSettings((envelope.data ?? {}) as SettingsData))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user, authLoading, router]);

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
        credentials: 'same-origin',
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      // ignore
    } finally {
      setSaving(false);
    }
  };

  const update = (key: keyof SettingsData, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="min-h-dvh bg-[#080e1a] text-white" dir="rtl">
      {/* Header */}
      <header className="border-b border-white/10 bg-[#0b1220] px-4 py-3 flex items-center gap-3">
        <button
          onClick={() => router.push('/dashboard')}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
        <h1 className="text-base font-semibold text-white">הגדרות</h1>
      </header>

      <div className="max-w-lg mx-auto px-4 py-6 space-y-6">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : (
          <>
            {/* Business profile */}
            <section className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-white">פרופיל עסקי</h2>
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-slate-300 text-xs">שם העסק</Label>
                  <Input
                    value={settings.businessName || ''}
                    onChange={(e) => update('businessName', e.target.value)}
                    className="bg-white/5 border-white/10 text-white"
                    placeholder="שם העסק שלך"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-slate-300 text-xs">מספר עוסק / ח.פ.</Label>
                  <Input
                    value={settings.taxId || ''}
                    onChange={(e) => update('taxId', e.target.value)}
                    className="bg-white/5 border-white/10 text-white"
                    placeholder="123456789"
                    inputMode="numeric"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-slate-300 text-xs">אימייל רואה חשבון</Label>
                  <Input
                    value={settings.accountantEmail || ''}
                    onChange={(e) => update('accountantEmail', e.target.value)}
                    className="bg-white/5 border-white/10 text-white"
                    placeholder="accountant@example.com"
                    type="email"
                    inputMode="email"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-slate-300 text-xs">אחוז מס הכנסה (%)</Label>
                  <Input
                    value={settings.incomeTaxRate != null ? String(settings.incomeTaxRate) : ''}
                    onChange={(e) => update('incomeTaxRate', e.target.value)}
                    className="bg-white/5 border-white/10 text-white"
                    placeholder="30"
                    inputMode="decimal"
                  />
                </div>
              </div>
              <Button
                className="w-full bg-blue-600 hover:bg-blue-500 gap-2"
                onClick={() => void handleSave()}
                disabled={saving}
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : saved ? (
                  <><CheckCircle className="w-4 h-4 text-emerald-300" /> נשמר!</>
                ) : (
                  <><Save className="w-4 h-4" /> שמור הגדרות</>
                )}
              </Button>
            </section>

            {/* Gmail integration — mirrors VEGA's one-shot "Sync All" flow */}
            <GmailIntegrationSection />
          </>
        )}
      </div>
    </div>
  );
}
