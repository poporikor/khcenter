import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusMessage } from "@/components/status-message";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { getGuardian } from "@/lib/data";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { updateGuardian } from "../../actions";
import { GuardianForm } from "../../guardian-form";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.guardianAdmin.metaEdit };
}

export default async function EditGuardianPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireManager();
  const { messages: m } = await getRequestMessages();
  const { id } = await params;
  const { saved } = await searchParams;
  const guardian = await getGuardian(session, id);
  if (!guardian) notFound();

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/clients"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {m.guardianAdmin.backToList}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">
          {formatMessage(m.guardianAdmin.editTitle, { name: guardian.name })}
        </h1>
        <p className="mt-1 text-base text-ink-700">{m.guardianAdmin.editIntro}</p>
      </div>

      {saved === "1" ? <StatusMessage tone="success">{m.guardianAdmin.saved}</StatusMessage> : null}

      <Card>
        <CardHeader>
          <CardTitle>{m.guardianAdmin.infoTitle}</CardTitle>
          <CardDescription>{m.guardianAdmin.editInfoDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <GuardianForm
            action={updateGuardian.bind(null, guardian.id)}
            initial={{
              name: guardian.name,
              relation: guardian.relation,
              phone: guardian.phone,
              email: guardian.email,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
