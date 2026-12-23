"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { setupUnfinished } from "@/lib/schemas/onboarding";
import { useOnboardingState } from "@/lib/hooks/use-onboarding";
import { isSetupSnoozed } from "@/lib/setup-snooze";

/**
 * Redirects a still-onboarding practice into the wizard (Platform Iter 1, B2).
 *
 * Mounted inside the dashboard shell. If the practice's status is 'onboarding'
 * (not yet live), the user is bounced to /onboarding instead of landing on a
 * half-empty dashboard. Live practices (status 'active', the demo included) are
 * untouched. Fails open: if the state can't load, we don't block the dashboard.
 *
 * EXCEPT when the doctor hit "Save & exit" in the wizard: that snoozes the
 * redirect for this browser session so they can actually look around (a
 * setup banner keeps the way back one click away). Without the escape hatch
 * the wizard was a trap.
 */
export function OnboardingRedirect() {
  const router = useRouter();
  const { data } = useOnboardingState();

  useEffect(() => {
    if (data && data.status !== "pilot" && setupUnfinished(data) && !isSetupSnoozed()) {
      router.replace("/onboarding");
    }
  }, [data, router]);

  return null;
}
