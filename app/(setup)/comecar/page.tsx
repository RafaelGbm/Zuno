import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { OnboardingWizard } from '@/components/onboarding/onboarding-wizard';
import { getCurrentPlan } from '@/lib/current-plan';
import { todayIso } from '@/lib/dates';

export const metadata: Metadata = { title: 'Montar o plano' };

export default async function StartPage() {
  const plan = await getCurrentPlan();
  // Plano já configurado: as mudanças são feitas na tela Plano.
  if (plan.onboardedAt) redirect('/plano');

  return (
    <main className="flex flex-1 flex-col">
      <OnboardingWizard today={todayIso()} />
    </main>
  );
}
