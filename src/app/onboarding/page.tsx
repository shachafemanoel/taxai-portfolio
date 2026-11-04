import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { getSettingsFirebase } from '@/lib/firebase/app-data';
import { normalizeSettingsRecord } from '@/lib/settings/normalize';
import { OnboardingWizard } from '@/components/product/OnboardingWizard';

export default async function OnboardingPage() {
  const user = await getSessionUserOrNull();
  if (!user?.id) {
    redirect('/');
  }

  const settings = normalizeSettingsRecord(
    (await getSettingsFirebase(user.id)) as Record<string, unknown> | null,
  );

  if (settings.onboardingCompletedAt) {
    redirect('/dashboard');
  }

  return <OnboardingWizard />;
}
