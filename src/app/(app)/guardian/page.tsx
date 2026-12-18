import type { Metadata } from "next";
import { signGuardianPackageAction } from "@/app/(app)/reports/actions";
import { GuardianSignatureForm } from "@/components/guardian-signature-form";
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
  searchParams: Promise<{ signed?: string }>;
}) {
  const session = await requireSession();
  const { locale, messages: m } = await getRequestMessages();
  const { signed } = await searchParams;
  const data = await getGuardianSummary(session);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink-900">{m.guardianApp.title}</h1>
        <p className="mt-1.5 text-base text-ink-700">{m.guardianApp.intro}</p>
        <p className="mt-2 text-sm text-ink-700">{m.guardianApp.pwaHint}</p>
      </div>

      {signed === "1" ? <StatusMessage tone="success">{m.reports.sign.signed}</StatusMessage> : null}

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
          <CardContent>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={data.signature.signedAt ? "success" : "warning"}>
                {data.signature.signedAt ? m.guardianApp.signed : m.guardianApp.notSigned}
              </Badge>
              {data.signature.signedAt ? (
                <span className="text-sm tabular-nums text-ink-700">
                  {formatDateTime(new Date(data.signature.signedAt), locale)}
                </span>
              ) : null}
              {data.signature.signerName ? (
                <span className="text-xs text-ink-700">({data.signature.signerName})</span>
              ) : null}
            </div>
            {data.signature.signedAt ? (
              <p className="mt-2 text-sm text-ink-700">{m.reports.sign.signed}</p>
            ) : session.role === "guardian" && data.signature.clientId ? (
              <GuardianSignatureForm
                clientId={data.signature.clientId}
                monthKey={data.signature.monthKey}
                returnTo="/guardian"
                action={signGuardianPackageAction}
                labels={{
                  signerLabel: "서명자 성명",
                  signerPlaceholder: "보호자 성명을 입력하세요",
                  padLabel: "전자서명 패드",
                  padHint: "위 영역에 마우스 또는 손가락으로 서명해 주세요.",
                  clear: "다시 쓰기",
                  submit: m.reports.sign.button,
                  requiredError: "서명자 성명과 전자서명을 모두 입력해 주세요.",
                }}
              />
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
