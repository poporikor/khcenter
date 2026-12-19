import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "./print-button";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { requireSession } from "@/lib/auth";
import { getNoteDetail, getOrgDisplayInfo } from "@/lib/data";
import {
  calcDurationMinutes,
  formatBirthDateOrBlank,
  formatKstClock,
  formatKstDate,
  isDualSignatureMissing,
  resolveServiceLocation,
} from "@/lib/form11";
import { formatDateTime, formatDateWithYear } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { NOTE_TEXT_FIELDS, noteSheetRows } from "@/lib/notes";
import { listServiceAreas } from "@/lib/services";
import { shortHash } from "@/lib/signature";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.notePrint.metaTitle };
}

export default async function NotePrintPage({ params }: { params: Promise<{ appointmentId: string }> }) {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/guardian");

  const { locale, messages: m } = await getRequestMessages();
  const { appointmentId } = await params;
  const [detail, areas, org] = await Promise.all([
    getNoteDetail(session, appointmentId),
    listServiceAreas(session),
    getOrgDisplayInfo(session),
  ]);
  if (!detail) notFound();
  const { appointment, note, signatures } = detail;
  const monthKey = formatKstDate(appointment.startAt).slice(0, 7);

  const back = (
    <Link
      href={`/notes/${appointment.id}`}
      className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
    >
      {m.notePrint.back}
    </Link>
  );

  // Only approved notes become a document; drafts would print unreviewed text.
  if (note?.status !== "approved") {
    return (
      <div className="space-y-4">
        {back}
        <StatusMessage tone="info">{m.notePrint.notApproved}</StatusMessage>
      </div>
    );
  }

  const rows = noteSheetRows(note.content, (code) => areas.find((area) => area.code === code)?.label ?? code).map(
    (row, index) => ({
      ...row,
      label: index === 0 ? m.noteDetail.fieldArea : m.noteFields[NOTE_TEXT_FIELDS[index - 1].key].label,
    }),
  );

  const durationMinutes = calcDurationMinutes(appointment.startAt, appointment.endAt);
  const location = resolveServiceLocation(appointment.room, org.address) || "—";
  const missingDual = org.requiresDualSignature && isDualSignatureMissing(signatures);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          {back}
          <Link
            href={`/notes/print?clientId=${appointment.clientId}&month=${monthKey}`}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-700 underline underline-offset-4"
          >
            {m.notePrint.monthlyPrintLink}
          </Link>
        </div>
        <PrintButton />
      </div>

      <article
        aria-labelledby="sheet-title"
        className="mx-auto max-w-3xl rounded-2xl border border-ivory-300 bg-white p-6 sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-sage-600">{org.orgName}</p>
          <span className="text-xs text-ink-700">
            {org.designatedMunicipality} ({org.template.guidelineYear})
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 id="sheet-title" className="font-display text-2xl font-bold text-ink-900">
            {m.notePrint.title}
          </h1>
          <Badge variant="neutral">{m.notePrint.singlePrintBadge}</Badge>
        </div>

        {missingDual ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-warning-ink/30 bg-warning-bg px-4 py-2.5 text-sm text-warning-ink"
          >
            {m.notePrint.dualSignatureWarning}
          </div>
        ) : null}

        <dl className="mt-6 grid grid-cols-1 gap-x-6 gap-y-2.5 border-y border-ivory-300 py-4 text-sm sm:grid-cols-2">
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{m.notePrint.serviceName}</dt>
            <dd className="text-ink-900">{appointment.serviceName || "—"}</dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{m.notePrint.location}</dt>
            <dd className="text-ink-900">{location}</dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{m.notePrint.child}</dt>
            <dd className="font-medium text-ink-900">{appointment.clientName}</dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{m.notePrint.clientBirthDate}</dt>
            <dd className="tabular-nums text-ink-900">
              {formatBirthDateOrBlank(appointment.clientBirthDate)}
            </dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{m.notePrint.datetime}</dt>
            <dd className="tabular-nums text-ink-900">
              {formatDateWithYear(appointment.startAt, locale)}{" "}
              {formatKstClock(appointment.startAt)}~{formatKstClock(appointment.endAt)} (
              {formatMessage(m.notePrint.durationMinutes, { minutes: durationMinutes })})
            </dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{m.notePrint.approval}</dt>
            <dd className="tabular-nums text-ink-900">
              {note.approvedAt ? formatDateWithYear(note.approvedAt, locale) : "—"} · v{note.version}
            </dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{m.notePrint.therapist}</dt>
            <dd className="text-ink-900">{appointment.therapistName}</dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{m.notePrint.providerBirthDate}</dt>
            <dd className="tabular-nums text-ink-900">
              {formatBirthDateOrBlank(appointment.therapistBirthDate)}
            </dd>
          </div>
        </dl>

        <dl className="mt-6 space-y-5">
          {rows.map((row) => (
            <div key={row.label} className="break-inside-avoid">
              <dt className="text-sm font-semibold text-ink-700">{row.label}</dt>
              <dd className="mt-1 whitespace-pre-wrap text-base text-ink-900">{row.value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-10 grid grid-cols-2 gap-6 break-inside-avoid text-sm text-ink-700">
          {[
            { label: m.notePrint.guardianSignature, sig: signatures.guardian },
            { label: m.notePrint.providerSignature, sig: signatures.provider },
          ].map(({ label, sig }) => (
            <div key={label} className="rounded-xl border border-ink-900/25 p-3">
              <p className="text-xs font-semibold text-ink-700">{label}</p>
              {sig ? (
                <div className="mt-2 space-y-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={sig.signatureDataUrl}
                    alt={label}
                    className="h-14 w-auto max-w-[180px] object-contain"
                  />
                  <p className="text-xs font-semibold text-ink-900">{sig.signerName}</p>
                  <p className="text-[11px] tabular-nums text-ink-700">
                    {m.notePrint.signedAtLabel}: {formatDateTime(new Date(sig.signedAt), locale)}
                  </p>
                  <p className="font-mono text-[11px] text-ink-500">
                    {m.notePrint.hashLabel}: {shortHash(sig.contentSha256, 12)}
                  </p>
                </div>
              ) : (
                <div className="mt-2 flex h-20 items-center justify-center rounded border border-dashed border-ink-300 text-xs text-ink-500">
                  {m.notePrint.blankSignature}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-end justify-between gap-4 break-inside-avoid border-t border-ink-900/30 pt-4 text-sm text-ink-700">
          <span className="font-semibold text-ink-900">
            {org.orgName}
            {org.representativeName ? ` · ${org.representativeName}` : ""}
          </span>
          <span>
            {m.notePrint.signatureOwner} {m.notePrint.signSuffix}
          </span>
        </div>
      </article>
    </div>
  );
}
