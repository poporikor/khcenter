import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { signConsent } from "@/app/(app)/consent/actions";
import { ConsentForm } from "@/app/(app)/consent/[clientId]/[type]/consent-form";
import { LanguageSwitcher } from "@/components/language-switcher";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import {
  CONSENT_TYPES,
  getConsentPageData,
  isConsentType,
  latestRecord,
  signMethodText,
} from "@/lib/consent";
import { formatDateWithYear, formatTime } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { isUuid } from "@/lib/validation";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.consent.metaTitle };
}
export const dynamic = "force-dynamic";

const crumb =
  "inline-flex min-h-11 items-center text-base font-semibold text-sage-700 underline underline-offset-4";

export default async function ConsentStepPage({
  params,
}: {
  params: Promise<{ clientId: string; type: string }>;
}) {
  const session = await requireSession();
  const { clientId, type } = await params;
  if (!isUuid(clientId) || !isConsentType(type)) notFound();

  const { locale, messages: m } = await getRequestMessages();
  const page = await getConsentPageData(session, clientId);
  if (!page) notFound();

  const item = m.consentTypes[type];
  const document = page.documents.find((entry) => entry.type === type);
  const latest = latestRecord(page.records, type);
  const signed = latest?.action === "sign" ? latest : undefined;
  const isGuardian = session.role === "guardian";
  const isTherapist = session.role === "therapist";
  const notApplicable = type === "legal_rep" && !page.client.under14;
  const canSign = Boolean(document) && !notApplicable && !isTherapist && page.signers.length > 0;
  // CO-06 재동의 안내. 보호자 로그인은 본인만 보이므로 지정 변경은 직원 화면에서만 판단한다.
  const reconsent = !signed
    ? null
    : document && signed.documentId !== document.id
      ? m.consent.reconsentDoc
      : !isGuardian && !page.signers.some((signer) => signer.id === signed.guardianId)
        ? m.consent.reconsentSigner
        : null;
  const formProps = {
    staffName: isGuardian ? null : session.name,
    signers: page.signers,
    messages: m,
  };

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
        <Link href={`/consent/${page.client.id}/history`} className={crumb}>
          {m.consent.historyCrumb}
        </Link>
      </div>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="warning">{m.consent.draftNotice}</Badge>
          <span className="text-base text-ink-700">
            {formatMessage(m.consent.age, { name: page.client.name, age: page.client.age })}
          </span>
        </div>
        <h1 className="font-display text-3xl leading-tight font-bold text-ink-900">{item.title}</h1>
        <p className="text-base text-ink-700">
          {formatMessage(m.consent.requirementLine, item)}{" "}
          {isTherapist ? m.consent.therapistReadOnly : m.consent.guardianSigns}
        </p>
      </header>

      <StatusMessage tone="info">{m.consent.draftBanner}</StatusMessage>

      <nav aria-label={m.consent.itemsAria} className="flex flex-wrap gap-2">
        {CONSENT_TYPES.filter((entry) => entry.type !== "legal_rep" || page.client.under14).map((entry) => {
          const active = entry.type === type;
          return (
            <Link
              key={entry.type}
              href={`/consent/${page.client.id}/${entry.type}`}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-base font-semibold ${
                active
                  ? "border-sage-600 bg-sage-100 text-sage-800"
                  : "border-ivory-300 bg-white text-ink-700 hover:bg-sage-50"
              }`}
            >
              {m.consentTypes[entry.type].label}
            </Link>
          );
        })}
      </nav>

      {document ? (
        <Card>
          <CardHeader>
            <CardTitle>{document.title}</CardTitle>
            <CardDescription className="text-base">
              {formatMessage(m.consent.docVersion, { version: document.docVersion })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-base leading-relaxed text-ink-900">{document.body}</p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-10 text-center text-base text-ink-700">
            {m.consent.noDocument}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{m.consent.signatureStatus}</CardTitle>
          <CardDescription className="text-base">{m.consent.signatureStatusDesc}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-base text-ink-900">
          {latest ? (
            <>
              <p>
                <Badge variant={signed ? "success" : "danger"}>
                  {signed ? m.consent.signed : m.consent.revoked}
                </Badge>{" "}
                {latest.signedName} · {formatDateWithYear(latest.signedAt, locale)} {formatTime(latest.signedAt, locale)} ·{" "}
                {formatMessage(m.consent.docVersion, { version: latest.docVersion })}
              </p>
              <p className="text-ink-700">{signMethodText(latest, m)}</p>
            </>
          ) : (
            <p className="text-ink-700">{m.consent.notSigned}</p>
          )}
        </CardContent>
      </Card>

      {reconsent ? <StatusMessage tone="info">{reconsent}</StatusMessage> : null}

      {notApplicable ? <StatusMessage tone="info">{m.consent.notApplicable}</StatusMessage> : null}

      {canSign && document ? (
        <Card>
          <CardHeader>
            <CardTitle>{signed ? m.consent.signAgain : m.consent.signNow}</CardTitle>
            <CardDescription className="text-base">
              {signed ? m.consent.signAgainDesc : m.consent.signNowDesc}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ConsentForm
              key={`sign-${type}`}
              intent="sign"
              action={signConsent.bind(null, page.client.id, type, "sign")}
              target={{ name: "document_id", value: document.id }}
              {...formProps}
            />
          </CardContent>
        </Card>
      ) : null}

      {canSign && signed ? (
        <details className="rounded-2xl border border-ivory-300 bg-white px-5 py-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold text-ink-900">
            {m.consent.revokeOpen}
          </summary>
          <div className="py-4">
            <ConsentForm
              key={`revoke-${type}`}
              intent="revoke"
              action={signConsent.bind(null, page.client.id, type, "revoke")}
              target={{ name: "record_id", value: signed.id }}
              {...formProps}
            />
          </div>
        </details>
      ) : null}

      {!canSign && !notApplicable && document ? (
        <StatusMessage tone="info">
          {isTherapist
            ? m.consent.therapistCannotSign
            : page.client.under14
              ? m.consent.under14Signer
              : m.consent.noSigner}
        </StatusMessage>
      ) : null}

      <div>
        <Button asChild variant="outline">
          <Link href={`/consent/${page.client.id}/history`}>{m.consent.viewHistory}</Link>
        </Button>
      </div>
    </div>
  );
}
