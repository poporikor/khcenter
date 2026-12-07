import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { listStaff } from "@/lib/data";
import { getRequestMessages } from "@/lib/i18n/server";
import { createClient } from "../actions";
import { ClientForm } from "../client-form";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.clientForm.newMeta };
}

export default async function NewClientPage() {
  const session = await requireManager();
  const { messages: m } = await getRequestMessages();
  const staff = await listStaff(session);

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/clients"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {m.clientDetail.back}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">{m.clientForm.newTitle}</h1>
        <p className="mt-1 text-base text-ink-700">{m.clientForm.newIntro}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{m.clientForm.basicInfo}</CardTitle>
          <CardDescription>{m.clientForm.newDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <ClientForm action={createClient} staff={staff} />
        </CardContent>
      </Card>
    </div>
  );
}
