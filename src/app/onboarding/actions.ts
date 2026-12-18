"use server";

import { redirect } from "next/navigation";
import { selfOnboard } from "@/lib/saas";

export async function onboardingAction(formData: FormData): Promise<void> {
  const result = await selfOnboard({
    centerName: String(formData.get("centerName") ?? ""),
    ownerName: String(formData.get("ownerName") ?? ""),
    ownerEmail: String(formData.get("ownerEmail") ?? ""),
    ownerPassword: String(formData.get("ownerPassword") ?? ""),
  });
  if (!result.ok) redirect(`/onboarding?error=${result.error}`);
  redirect(`/onboarding?done=${result.tenantId}`);
}
