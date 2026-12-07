import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import {
  consentTypeLabel,
  getConsentPageData,
  recordStatus,
  signMethodText,
} from "@/lib/consent";
import { formatDateWithYear, formatTime } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { isUuid } from "@/lib/validation";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.consent.historyMetaTitle };
}
export const dynamic = "force-dynamic";

const crumb =
  "inline-flex min-h-11 items-center text-base font-semibold text-sage-700 underline underline-offset-4";

export default async function ConsentHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireSession();
  const { clientId } = await params;
  const { saved } = await searchParams;
  if (!isUuid(clientId)) notFound();

  const { locale, messages: m } = await getRequestMessages();
  const page = await getConsentPageData(session, clientId);
  if (!page) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="flex justify-end">
        <LanguageSwitcher label={m.language.label} />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href={`/clients/${page.client.id}`} className={crumb}>
          {page.client.name}
        </Link>
        <span aria-hidden="true" className="text-ink-700">/</span>
        <Link href={`/consent/${page.client.id}/privacy`} className={crumb}>
          {m.consent.consentScreenCrumb}
        </Link>
      </div>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="warning">{m.consent.draftNotice}</Badge>
          <span className="text-base text-ink-700">
            {formatMessage(m.consent.ageWithCount, {
              name: page.client.name,
              age: page.client.age,
              count: page.records.length,
            })}
          </span>
        </div>
        <h1 className="font-display text-3xl leading-tight font-bold text-ink-900">
          {m.consent.historyTitle}
        </h1>
        <p className="text-base text-ink-700">{m.consent.historyIntro}</p>
      </header>

      {saved ? (
        <StatusMessage tone="success">
          {saved === "revoke" ? m.consent.savedRevoke : m.consent.savedSign}
        </StatusMessage>
      ) : null}

      {page.records.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-base text-ink-700">
            <p>{m.consent.historyEmpty}</p>
            <Link href={`/consent/${page.client.id}/privacy`} className={crumb}>
              {m.consent.goConsent}
            </Link>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-4">
          {page.records.map((record) => {
            const status = recordStatus(record, page.records, page.documents, m);
            return (
              <li key={record.id}>
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>{consentTypeLabel(record.type, m)}</CardTitle>
                      <Badge variant={status.variant}>{status.label}</Badge>
                      <Badge variant="neutral">
                        {formatMessage(m.consent.docVersion, { version: record.docVersion })}
                      </Badge>
                    </div>
                    <CardDescription className="text-base">
                      {formatMessage(m.consent.signedBy, { name: record.signedName })} ·{" "}
                      {formatDateWithYear(record.signedAt, locale)} {formatTime(record.signedAt, locale)}
                      <br />
                      {signMethodText(record, m)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <details className="rounded-xl border border-ivory-300 bg-ivory-100/60 px-4 py-2">
                      <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold text-ink-900">
                        {m.consent.viewSignedText}
                      </summary>
                      <p className="mt-2 whitespace-pre-wrap pb-3 text-base leading-relaxed text-ink-900">
                        {record.signedText}
                      </p>
                    </details>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
