import type { Metadata } from "next";
import Link from "next/link";
import { PrintButton } from "@/app/(app)/notes/[appointmentId]/print/print-button";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireSession } from "@/lib/auth";
import { currentMonthKey, isMonthKey } from "@/lib/billing-rules";
import { getMonthlyForm11Data, listClientOptions } from "@/lib/data";
import {
  formatBirthDateOrBlank,
  formatKstClock,
  formatKstDate,
  isDualSignatureMissing,
  resolveServiceLocation,
} from "@/lib/form11";
import { formatDateTime } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { NOTE_TEXT_FIELDS } from "@/lib/notes";
import { listServiceAreas } from "@/lib/services";
import { shortHash } from "@/lib/signature";
import { isUuid } from "@/lib/validation";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.monthlyNotePrint.metaTitle };
}

export default async function MonthlyNotePrintPage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string; month?: string }>;
}) {
  const session = await requireSession();
  const { locale, messages: m } = await getRequestMessages();
  const t = m.monthlyNotePrint;
  const params = await searchParams;
  const isGuardian = session.role === "guardian";

  const month = params.month && isMonthKey(params.month) ? params.month : currentMonthKey();
  const [clients, areas] = await Promise.all([
    listClientOptions(session),
    listServiceAreas(session),
  ]);

  const selectedClientId =
    params.clientId && isUuid(params.clientId) && clients.some((c) => c.id === params.clientId)
      ? params.clientId
      : clients[0]?.id ?? "";

  const data = selectedClientId
    ? await getMonthlyForm11Data(session, { clientId: selectedClientId, month })
    : null;

  const areaLabel = (code: string) =>
    areas.find((area) => area.code === code)?.label ?? code;

  const backHref = isGuardian ? "/guardian" : "/notes";
  const backLabel = isGuardian ? t.backToGuardian : t.backToNotes;

  return (
    <div className="space-y-6">
      <div className="no-print space-y-4 rounded-2xl border border-ivory-300 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={backHref}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
          >
            {backLabel}
          </Link>
          <PrintButton />
        </div>

        <form method="GET" action="/notes/print" className="grid gap-3 sm:grid-cols-[1fr_11rem_auto] sm:items-end">
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            {t.selectClient}
            <select
              name="clientId"
              defaultValue={selectedClientId}
              className="min-h-11 w-full rounded-xl border border-ivory-300 bg-white px-3 py-2 text-base text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            {t.selectMonth}
            <input
              type="month"
              name="month"
              defaultValue={month}
              className="min-h-11 w-full rounded-xl border border-ivory-300 bg-white px-3 py-2 text-base tabular-nums text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
            />
          </label>
          <Button type="submit" variant="outline" className="min-h-11">
            {t.applyFilter}
          </Button>
        </form>
      </div>

      {!selectedClientId || !data ? (
        <StatusMessage tone="info">{t.noClient}</StatusMessage>
      ) : (
        <article
          aria-labelledby="form11-title"
          className="mx-auto max-w-4xl rounded-2xl border border-ivory-300 bg-white p-5 sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0"
        >
          <header className="border-b-2 border-ink-900 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-700">
              <span className="font-semibold text-sage-700">
                {data.org.orgName} · {data.org.designatedMunicipality} ({data.org.template.guidelineYear})
              </span>
              <span>{data.org.template.lawSource}</span>
            </div>
            <h1 id="form11-title" className="mt-1.5 font-display text-2xl font-bold text-ink-900">
              {t.title}
            </h1>
            <p className="mt-0.5 text-sm text-ink-700">{t.subtitle}</p>
          </header>

          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border border-ink-900/30 bg-ivory-100/60 p-3.5 text-sm sm:grid-cols-4 print:bg-white">
            <div>
              <dt className="text-xs font-semibold text-ink-700">{t.orgName}</dt>
              <dd className="font-semibold text-ink-900">{data.org.orgName}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-700">{t.targetMonth}</dt>
              <dd className="font-semibold tabular-nums text-ink-900">{data.month}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-700">{t.clientName}</dt>
              <dd className="font-semibold text-ink-900">{data.client.name}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-700">{t.clientBirthDate}</dt>
              <dd className="tabular-nums text-ink-900">{formatBirthDateOrBlank(data.client.birthDate)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-700">{t.providerName}</dt>
              <dd className="text-ink-900">
                {data.providers.length > 0
                  ? data.providers.map((p) => p.name).join(", ")
                  : data.client.primaryTherapistName || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-700">{t.providerBirthDate}</dt>
              <dd className="tabular-nums text-ink-900">
                {data.providers.length > 0
                  ? data.providers.map((p) => formatBirthDateOrBlank(p.birthDate)).join(", ")
                  : formatBirthDateOrBlank(data.client.primaryTherapistBirthDate)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-700">{t.serviceName}</dt>
              <dd className="text-ink-900">
                {data.serviceNames.length > 0 ? data.serviceNames.join(", ") : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-700">{t.totalSessions}</dt>
              <dd className="font-semibold tabular-nums text-ink-900">
                {formatMessage(m.common.sessions, { count: data.summary.totalSessions })} ·{" "}
                {data.summary.totalMinutes}
                {t.minutesUnit}
              </dd>
            </div>
          </dl>

          {data.org.requiresDualSignature && data.summary.missingAnySignatureCount > 0 ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-warning-ink/30 bg-warning-bg px-4 py-3 text-sm text-warning-ink"
            >
              <Badge variant="warning">{t.dualSigWarningTitle}</Badge>
              <span>
                {formatMessage(t.dualSigWarningBody, {
                  count: data.summary.missingAnySignatureCount,
                })}
              </span>
            </div>
          ) : null}

          <div className="mt-5 overflow-x-auto">
            {data.sessions.length === 0 ? (
              <p className="rounded-xl border border-ivory-300 py-10 text-center text-sm text-ink-700">
                {t.noSessions}
              </p>
            ) : (
              <table className="w-full border-collapse border border-ink-900/30 text-xs">
                <thead>
                  <tr className="bg-ivory-100 text-left text-ink-900 print:bg-ivory-100">
                    <th className="w-20 border border-ink-900/25 px-2 py-2 font-semibold">{t.colDate}</th>
                    <th className="w-24 border border-ink-900/25 px-2 py-2 font-semibold">{t.colTime}</th>
                    <th className="w-20 border border-ink-900/25 px-2 py-2 font-semibold">{t.colLocation}</th>
                    <th className="border border-ink-900/25 px-2 py-2 font-semibold">{t.colContent}</th>
                    <th className="w-28 border border-ink-900/25 px-2 py-2 text-center font-semibold">
                      {t.colGuardianSign}
                    </th>
                    <th className="w-28 border border-ink-900/25 px-2 py-2 text-center font-semibold">
                      {t.colProviderSign}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.sessions.map((s) => {
                    const missingDual =
                      data.org.requiresDualSignature && isDualSignatureMissing(s.signatures);
                    const location = resolveServiceLocation(s.room, data.org.address) || "—";
                    const contentSummary = s.note
                      ? [
                          s.note.content.domain
                            ? `${areaLabel(s.note.content.domain)}${
                                s.note.content.domain === "other" && s.note.content.domain_memo
                                  ? ` (${s.note.content.domain_memo})`
                                  : ""
                              }`
                            : "",
                          ...NOTE_TEXT_FIELDS.map((field) => {
                            const val = s.note?.content[field.key]?.trim();
                            return val ? `${m.noteFields[field.key].label}: ${val}` : "";
                          }),
                        ].filter(Boolean)
                      : [];

                    return (
                      <tr
                        key={s.appointmentId}
                        className={`break-inside-avoid align-top ${
                          missingDual ? "bg-warning-bg/30 print:bg-white" : ""
                        }`}
                      >
                        <td className="border border-ink-900/25 px-2 py-2 tabular-nums">
                          <div className="font-semibold text-ink-900">{formatKstDate(s.startAt)}</div>
                          {s.serviceName ? (
                            <div className="mt-0.5 text-[11px] text-ink-700">{s.serviceName}</div>
                          ) : null}
                          {!isGuardian ? (
                            <Link
                              href={`/notes/${s.appointmentId}/print`}
                              className="no-print mt-1 inline-block text-[11px] font-medium text-sage-600 underline underline-offset-2"
                            >
                              {t.sessionOptionPrint}
                            </Link>
                          ) : null}
                        </td>
                        <td className="border border-ink-900/25 px-2 py-2 tabular-nums text-ink-900">
                          <div>
                            {formatKstClock(s.startAt)}~{formatKstClock(s.endAt)}
                          </div>
                          <div className="mt-0.5 font-semibold text-ink-700">
                            {s.durationMinutes}
                            {t.minutesUnit}
                          </div>
                        </td>
                        <td className="border border-ink-900/25 px-2 py-2 text-ink-900">
                          <div>{location}</div>
                          <div className="mt-0.5 text-[11px] text-ink-700">{s.therapistName}</div>
                        </td>
                        <td className="border border-ink-900/25 px-2 py-2 text-ink-900">
                          {s.note ? (
                            <div className="space-y-0.5">
                              {contentSummary.length > 0 ? (
                                contentSummary.map((line, idx) => (
                                  <p key={idx} className="whitespace-pre-wrap leading-snug">
                                    {line}
                                  </p>
                                ))
                              ) : (
                                <p className="text-ink-500">—</p>
                              )}
                              <p className="pt-0.5 text-[11px] text-ink-500">
                                {m.status.note[s.note.status]} · v{s.note.version}
                              </p>
                            </div>
                          ) : (
                            <span className="text-warning-ink">{t.missingNote}</span>
                          )}
                        </td>
                        <td className="border border-ink-900/25 px-2 py-2 text-center">
                          {s.signatures.guardian ? (
                            <div className="space-y-1">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={s.signatures.guardian.signatureDataUrl}
                                alt={t.colGuardianSign}
                                className="mx-auto h-10 w-auto max-w-[96px] object-contain"
                              />
                              <p className="text-[11px] font-medium text-ink-900">
                                {s.signatures.guardian.signerName}
                              </p>
                              <p className="text-[10px] tabular-nums text-ink-700">
                                {formatDateTime(new Date(s.signatures.guardian.signedAt), locale)}
                              </p>
                              <p className="font-mono text-[10px] text-ink-500">
                                {t.hashShort}:{shortHash(s.signatures.guardian.contentSha256, 8)}
                              </p>
                            </div>
                          ) : (
                            <div className="flex h-16 flex-col items-center justify-center rounded border border-dashed border-ink-300 text-[11px] text-ink-500">
                              <span>{t.blankHandwritten}</span>
                              {data.org.requiresDualSignature ? (
                                <span className="mt-0.5 font-semibold text-warning-ink">
                                  {t.unsignedShort}
                                </span>
                              ) : null}
                            </div>
                          )}
                        </td>
                        <td className="border border-ink-900/25 px-2 py-2 text-center">
                          {s.signatures.provider ? (
                            <div className="space-y-1">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={s.signatures.provider.signatureDataUrl}
                                alt={t.colProviderSign}
                                className="mx-auto h-10 w-auto max-w-[96px] object-contain"
                              />
                              <p className="text-[11px] font-medium text-ink-900">
                                {s.signatures.provider.signerName}
                              </p>
                              <p className="text-[10px] tabular-nums text-ink-700">
                                {formatDateTime(new Date(s.signatures.provider.signedAt), locale)}
                              </p>
                              <p className="font-mono text-[10px] text-ink-500">
                                {t.hashShort}:{shortHash(s.signatures.provider.contentSha256, 8)}
                              </p>
                            </div>
                          ) : (
                            <div className="flex h-16 flex-col items-center justify-center rounded border border-dashed border-ink-300 text-[11px] text-ink-500">
                              <span>{t.blankHandwritten}</span>
                              {data.org.requiresDualSignature ? (
                                <span className="mt-0.5 font-semibold text-warning-ink">
                                  {t.unsignedShort}
                                </span>
                              ) : null}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-ivory-100 font-semibold text-ink-900">
                    <td colSpan={2} className="border border-ink-900/25 px-2 py-2 tabular-nums">
                      {t.totalRowLabel}:{" "}
                      {formatMessage(m.common.sessions, { count: data.summary.totalSessions })} ·{" "}
                      {data.summary.totalMinutes}
                      {t.minutesUnit}
                    </td>
                    <td colSpan={4} className="border border-ink-900/25 px-2 py-2 tabular-nums">
                      {formatMessage(t.signedBothSummary, {
                        signed: data.summary.signedBothCount,
                        total: data.summary.totalSessions,
                      })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>

          <footer className="mt-8 break-inside-avoid border-t border-ink-900/40 pt-5 text-sm text-ink-900">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="text-xs text-ink-700">{t.ownerConfirmTitle}</p>
                <p className="mt-1 font-semibold">
                  {data.org.orgName}
                  {data.org.representativeName ? ` · ${data.org.representativeName}` : ""}
                </p>
              </div>
              <div className="min-w-[14rem] border-t border-ink-900 pt-2 text-right text-sm text-ink-700">
                {t.ownerConfirmStamp}
              </div>
            </div>
          </footer>
        </article>
      )}
    </div>
  );
}
