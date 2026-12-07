import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { getRequestMessages } from "@/lib/i18n/server";
import { isUuid } from "@/lib/validation";
import { createGuardian } from "../actions";
import { GuardianForm } from "../guardian-form";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.guardianAdmin.metaNew };
}

export default async function NewGuardianPage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string }>;
}) {
  await requireManager();
  const { messages: m } = await getRequestMessages();
  const { clientId } = await searchParams;
  const safeClientId = clientId && isUuid(clientId) ? clientId : undefined;

  return (
    <div className="space-y-8">
      <div>
        <Link
          href={safeClientId ? `/clients/${safeClientId}/edit` : "/clients"}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {safeClientId ? m.guardianAdmin.backToClientEdit : m.guardianAdmin.backToList}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">{m.guardianAdmin.newTitle}</h1>
        <p className="mt-1 text-base text-ink-700">{m.guardianAdmin.newIntro}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{m.guardianAdmin.infoTitle}</CardTitle>
          <CardDescription>{m.guardianAdmin.newInfoDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <GuardianForm action={createGuardian} clientId={safeClientId} />
        </CardContent>
      </Card>
    </div>
  );
}
