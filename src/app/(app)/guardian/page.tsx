import type { Metadata } from "next";
import Link from "next/link";
import { signGuardianPackageAction } from "@/app/(app)/reports/actions";
import { GuardianSignatureForm } from "@/components/guardian-signature-form";
import { SignatureEvidence } from "@/components/signature-evidence";
import { StatusMessage } from "@/components/status-message";
import { requireSession } from "@/lib/auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateOnly, formatDateTime } from "@/lib/format";
import { getRequestMessages } from "@/lib/i18n/server";
import { getGuardianSummary } from "@/lib/expansion";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.guardianApp.metaTitle };
}

export default async function GuardianPage({
  searchParams,
}: {
  searchParams: Promise<{ signed?: string; signError?: string }>;
}) {
  const session = await requireSession();
  const { locale, messages: m } = await getRequestMessages();
  const { signed, signError } = await searchParams;
  const data = await getGuardianSummary(session);
  const s = m.reports.sign;
  const signErrorText = signError
    ? s.errors[
        (signError === "save_failed" ? "saveFailed" : signError) as keyof typeof s.errors
      ] ?? s.errors.saveFailed
    : null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink-900">{m.guardianApp.title}</h1>
        <p className="mt-1.5 text-base text-ink-700">{m.guardianApp.intro}</p>
        <p className="mt-2 text-sm text-ink-700">{m.guardianApp.pwaHint}</p>
      </div>

      {signed === "1" ? <StatusMessage tone="success">{s.signed}</StatusMessage> : null}
      {signErrorText ? <StatusMessage tone="error">{signErrorText}</StatusMessage> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{m.guardianApp.scheduleTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            {data.appointments.length === 0 ? (
              <p className="py-6 text-center text-base text-ink-700">{m.guardianApp.noSchedule}</p>
            ) : (
              <ul className="divide-y divide-ivory-200">
                {data.appointments.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <span className="font-medium text-ink-900">{a.clientName}</span>
                    <span className="text-sm tabular-nums text-ink-700">
                      {formatDateTime(new Date(a.startAt), locale)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{m.guardianApp.reportsTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            {data.reports.length === 0 ? (
              <p className="py-6 text-center text-base text-ink-700">{m.guardianApp.noReports}</p>
            ) : (
              <ul className="divide-y divide-ivory-200">
                {data.reports.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <span className="text-sm text-ink-700">
                      {formatDateOnly(r.periodStart, locale)} – {formatDateOnly(r.periodEnd, locale)}
                    </span>
                    <Badge variant={r.status === "published" ? "success" : "info"}>{r.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{m.guardianApp.missionsTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            {data.missions.length === 0 ? (
              <p className="py-6 text-center text-base text-ink-700">{m.guardianApp.noMissions}</p>
            ) : (
              <ul className="divide-y divide-ivory-200">
                {data.missions.map((mi) => (
                  <li key={mi.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <span className="font-medium text-ink-900">{mi.title}</span>
                    <span className="text-sm text-ink-700">
                      {mi.clientName} · <Badge variant={mi.status === "done" ? "success" : "neutral"}>{mi.status}</Badge>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{m.guardianApp.signatureTitle}</CardTitle>
            <CardDescription>{data.signature.monthKey}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.signature.signedAt ? (
              <div className="space-y-2">
                <SignatureEvidence
                  locale={locale}
                  signedLabel={m.guardianApp.signed}
                  signedAt={data.signature.signedAt}
                  signerName={data.signature.signerName}
                  signatureDataUrl={data.signature.signatureDataUrl}
                  signatureSha256={data.signature.signatureSha256}
                  contentSha256={data.signature.contentSha256}
                  labels={{
                    previewAlt: s.previewAlt,
                    imageHash: s.imageHash,
                    contentHash: s.contentHash,
                    version: s.version,
                  }}
                />
                <p className="text-sm text-ink-700">{s.signed}</p>
              </div>
            ) : (
              <div className="space-y-2">
                <Badge variant="warning">{m.guardianApp.notSigned}</Badge>
                {session.role === "guardian" && data.signature.clientId ? (
                  <GuardianSignatureForm
                    clientId={data.signature.clientId}
                    monthKey={data.signature.monthKey}
                    returnTo="/guardian"
                    action={signGuardianPackageAction}
                    labels={{
                      signerLabel: s.signerLabel,
                      signerPlaceholder: s.signerPlaceholder,
                      padLabel: s.padLabel,
                      padHint: s.padHint,
                      clear: s.clear,
                      submit: s.button,
                      requiredError: s.requiredError,
                    }}
                  />
                ) : null}
              </div>
            )}
            <div className="border-t border-ivory-200 pt-3">
              <Link
                href={
                  data.signature.clientId
                    ? `/notes/print?clientId=${data.signature.clientId}&month=${data.signature.monthKey}`
                    : "/notes/print"
                }
                className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
              >
                {m.notes.monthlyPrintButton}
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
