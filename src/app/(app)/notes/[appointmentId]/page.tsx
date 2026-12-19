import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { saveNote, signSessionAction } from "./actions";
import { NoteForm } from "./note-form";
import { VoiceMemo } from "./voice-memo";
import { GuardianSignatureForm } from "@/components/guardian-signature-form";
import { SignatureEvidence } from "@/components/signature-evidence";
import { AppointmentStatusBadge, NoteStatusBadge } from "@/components/status-badge";
import { StatusMessage } from "@/components/status-message";
import { NextStepBanner } from "@/components/step-process-banner";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { getNoteDetail, listAudioAssets, listVoiceDrafts } from "@/lib/data";
import { formatDateWithYear, formatTime, kstDateKey } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { suggestMissions } from "@/lib/mission-rules";
import { listMissionsForAppointment } from "@/lib/missions";
import { EMPTY_NOTE_CONTENT, NOTE_TEXT_FIELDS } from "@/lib/notes";
import { listServiceAreas } from "@/lib/services";
import { getSessionSignatures } from "@/lib/session-signatures";
import { MissionPanel } from "./mission-panel";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.noteDetail.metaTitle };
}

export default async function NotePage({
  params,
  searchParams,
}: {
  params: Promise<{ appointmentId: string }>;
  searchParams: Promise<{ saved?: string; signSaved?: string; signError?: string }>;
}) {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/guardian");

  const { locale, messages: m } = await getRequestMessages();
  const { appointmentId } = await params;
  const { saved, signSaved, signError } = await searchParams;
  const [detail, areas, drafts, audios, missions, signatures] = await Promise.all([
    getNoteDetail(session, appointmentId),
    listServiceAreas(session),
    listVoiceDrafts(session, appointmentId),
    listAudioAssets(session, appointmentId),
    listMissionsForAppointment(session, appointmentId),
    getSessionSignatures(session, appointmentId),
  ]);
  if (!detail) notFound();

  const sigLabels = m.reports.sign;
  const signErrorText = signError
    ? sigLabels.errors[
        (signError === "save_failed" ? "saveFailed" : signError) as keyof typeof sigLabels.errors
      ] ?? sigLabels.errors.saveFailed
    : null;
  const bothSigned = Boolean(signatures.provider && signatures.guardian);
  const boundSignAction = signSessionAction.bind(null, detail.appointment.id);
  const methodLabel = (method: string) => {
    if (method === "guardian_login") return m.noteDetail.methodGuardianLogin;
    if (method === "in_person") return m.noteDetail.methodInPerson;
    return m.noteDetail.methodProviderLogin;
  };

  const content = detail.note?.content ?? EMPTY_NOTE_CONTENT;
  const areaLabel = (code: string) =>
    areas.find((area) => area.code === code)?.label ?? code;
  const suggestions = suggestMissions(
    content.domain === "other" ? "play" : content.domain || "play",
    content.goal,
    3,
  );

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {m.noteDetail.backHome}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold text-ink-900 sm:text-3xl">
            {formatMessage(m.noteDetail.title, { name: detail.appointment.clientName })}
          </h1>
          <AppointmentStatusBadge status={detail.appointment.status} />
          {detail.note ? (
            <NoteStatusBadge status={detail.note.status} />
          ) : (
            <Badge variant="warning">
              <span aria-hidden>!</span>
              {m.noteDetail.missing}
            </Badge>
          )}
        </div>
        <p className="mt-1 text-base text-ink-700">
          {formatDateWithYear(detail.appointment.startAt, locale)} {formatTime(detail.appointment.startAt, locale)} ·{" "}
          {detail.appointment.therapistName}
          {detail.appointment.room ? ` · ${detail.appointment.room}` : ""}
        </p>
      </div>

      {saved === "1" ? <StatusMessage tone="success">{m.noteDetail.saved}</StatusMessage> : null}

      {detail.note?.status === "approved" ? (
        <div className="space-y-3">
          <NextStepBanner
            badge={m.common.nextStep}
            title={m.noteDetail.nextStepTitle}
            description={m.noteDetail.nextStepDesc}
            actions={[
              { label: m.noteDetail.nextStepMission, href: "#missions", variant: "outline" },
              { label: m.noteDetail.nextStepReport, href: "/reports", variant: "default" },
            ]}
          />
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href={`/notes/print?clientId=${detail.appointment.clientId}&month=${kstDateKey(detail.appointment.startAt).slice(0, 7)}`}
              className="inline-flex min-h-11 items-center text-base font-semibold text-sage-600 underline underline-offset-4"
            >
              {m.notePrint.monthlyPrintLink}
            </Link>
            <Link
              href={`/notes/${detail.appointment.id}/print`}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-700 underline underline-offset-4"
            >
              {m.noteDetail.printLink}
            </Link>
          </div>
        </div>
      ) : null}

      <VoiceMemo appointmentId={detail.appointment.id} drafts={drafts} />

      {audios.length > 0 ? (
        <section aria-labelledby="audio-title" className="space-y-3 rounded-2xl border border-ivory-300 bg-white p-4 sm:p-6">
          <h2 id="audio-title" className="font-display text-xl font-bold text-ink-900">{m.noteDetail.audioTitle}</h2>
          <p className="text-base text-ink-700">{m.noteDetail.audioDesc}</p>
          <ul className="space-y-3">
            {audios.map((audio) => (
              <li key={audio.id} className="rounded-lg border border-ivory-300 bg-ivory-100 p-3">
                <p className="text-base text-ink-700">
                  {formatDateWithYear(audio.createdAt, locale)} {formatTime(audio.createdAt, locale)} ·{" "}
                  {audio.source === "upload" ? m.noteDetail.audioUploaded : m.noteDetail.audioRecorded}
                  {audio.durationSec != null
                    ? formatMessage(m.noteDetail.audioSeconds, { seconds: audio.durationSec })
                    : ""}
                  {formatMessage(m.noteDetail.audioKeepUntil, {
                    date: formatDateWithYear(audio.expiresAt, locale),
                  })}
                </p>
                <audio controls preload="none" className="mt-2 w-full" src={`/api/notes/${detail.appointment.id}/audio/${audio.id}`} aria-label={m.noteDetail.audioPlay} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div id="missions">
        <MissionPanel
          appointmentId={detail.appointment.id}
          clientId={detail.appointment.clientId}
          canApprove={session.role === "owner" || session.role === "manager"}
          missions={missions}
          suggestions={suggestions}
          m={m}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>{m.noteDetail.writeTitle}</CardTitle>
            <CardDescription>
              {m.noteDetail.writeDesc}
              {detail.note ? formatMessage(m.noteDetail.versionNow, { version: detail.note.version }) : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <NoteForm
              action={saveNote.bind(null, detail.appointment.id)}
              content={content}
              areas={areas}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{m.noteDetail.historyTitle}</CardTitle>
            <CardDescription>{m.noteDetail.historyDesc}</CardDescription>
          </CardHeader>
          <CardContent>
            {detail.history.length === 0 ? (
              <p className="py-10 text-center text-base text-ink-700">{m.noteDetail.noHistory}</p>
            ) : (
              <ol className="space-y-3">
                {detail.history.map((revision, index) => (
                  <li key={revision.version}>
                    <details
                      open={index === 0}
                      className="rounded-lg border border-ivory-300 bg-ivory-100 p-3"
                    >
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink-900">v{revision.version}</span>
                        <span className="flex items-center gap-2">
                          <span className="text-xs text-ink-700">
                            {formatDateWithYear(revision.createdAt, locale)}
                          </span>
                          <NoteStatusBadge status={revision.status} />
                        </span>
                      </summary>
                      <dl className="mt-3 space-y-2">
                        <div>
                          <dt className="text-xs font-semibold text-ink-700">{m.noteDetail.fieldArea}</dt>
                          <dd className="whitespace-pre-wrap text-sm text-ink-900">
                            {revision.content.domain
                              ? `${areaLabel(revision.content.domain)}${
                                  revision.content.domain === "other" &&
                                  revision.content.domain_memo
                                    ? ` (${revision.content.domain_memo})`
                                    : ""
                                }`
                              : "—"}
                          </dd>
                        </div>
                        {NOTE_TEXT_FIELDS.map((field) => (
                          <div key={field.key}>
                            <dt className="text-xs font-semibold text-ink-700">
                              {m.noteFields[field.key].label}
                            </dt>
                            <dd className="whitespace-pre-wrap text-sm text-ink-900">
                              {revision.content[field.key] || "—"}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      {detail.note?.status === "approved" ? (
        <NextStepBanner
          badge={m.common.nextStep}
          title={m.noteDetail.nextStepTitle}
          description={m.noteDetail.nextStepDesc}
          actions={[
            { label: m.noteDetail.nextStepMission, href: "#missions", variant: "outline" },
            { label: m.noteDetail.nextStepReport, href: "/reports", variant: "default" },
          ]}
        />
      ) : null}

      <section id="signatures">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>{m.noteDetail.signaturesTitle}</CardTitle>
              <Badge variant={bothSigned ? "success" : "warning"}>
                {bothSigned ? m.noteDetail.signaturesBothDone : m.noteDetail.signaturesIncomplete}
              </Badge>
            </div>
            <CardDescription>{m.noteDetail.signaturesDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {signSaved ? <StatusMessage tone="success">{m.noteDetail.signaturesSaved}</StatusMessage> : null}
            {signErrorText ? <StatusMessage tone="error">{signErrorText}</StatusMessage> : null}

            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-xl border border-ivory-300 bg-ivory-100/60 p-4">
                <h3 className="font-display text-base font-bold text-ink-900">
                  {m.noteDetail.providerSigTitle}
                </h3>
                {signatures.provider ? (
                  <div className="mt-3 space-y-3">
                    <SignatureEvidence
                      locale={locale}
                      signedLabel={m.guardianApp.signed}
                      signedAt={signatures.provider.signedAt}
                      signerName={signatures.provider.signerName}
                      methodLabel={methodLabel(signatures.provider.method)}
                      version={signatures.provider.version}
                      signatureDataUrl={signatures.provider.signatureDataUrl}
                      signatureSha256={signatures.provider.signatureSha256}
                      contentSha256={signatures.provider.contentSha256}
                      labels={{
                        previewAlt: sigLabels.previewAlt,
                        imageHash: sigLabels.imageHash,
                        contentHash: sigLabels.contentHash,
                        version: sigLabels.version,
                      }}
                    />
                    <details className="pt-1">
                      <summary className="cursor-pointer text-xs font-medium text-ink-600 underline underline-offset-2">
                        {m.noteDetail.reSignToggle}
                      </summary>
                      <GuardianSignatureForm
                        idPrefix={`session-provider-re-${detail.appointment.id}`}
                        defaultSignerName={session.name}
                        extraFields={{
                          signer_kind: "provider",
                          supersedes_id: signatures.provider.id,
                        }}
                        action={boundSignAction}
                        labels={{
                          signerLabel: sigLabels.signerLabel,
                          signerPlaceholder: m.noteDetail.providerSignerPlaceholder,
                          padLabel: sigLabels.padLabel,
                          padHint: sigLabels.padHint,
                          clear: sigLabels.clear,
                          submit: sigLabels.button,
                          requiredError: sigLabels.requiredError,
                        }}
                      />
                    </details>
                  </div>
                ) : (
                  <div className="mt-2">
                    <Badge variant="warning">{m.noteDetail.notSignedYet}</Badge>
                    <GuardianSignatureForm
                      idPrefix={`session-provider-${detail.appointment.id}`}
                      defaultSignerName={session.name}
                      extraFields={{ signer_kind: "provider" }}
                      action={boundSignAction}
                      labels={{
                        signerLabel: sigLabels.signerLabel,
                        signerPlaceholder: m.noteDetail.providerSignerPlaceholder,
                        padLabel: sigLabels.padLabel,
                        padHint: sigLabels.padHint,
                        clear: sigLabels.clear,
                        submit: sigLabels.button,
                        requiredError: sigLabels.requiredError,
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-ivory-300 bg-ivory-100/60 p-4">
                <h3 className="font-display text-base font-bold text-ink-900">
                  {m.noteDetail.guardianSigTitle}
                </h3>
                {signatures.guardian ? (
                  <div className="mt-3 space-y-3">
                    <SignatureEvidence
                      locale={locale}
                      signedLabel={m.guardianApp.signed}
                      signedAt={signatures.guardian.signedAt}
                      signerName={signatures.guardian.signerName}
                      methodLabel={methodLabel(signatures.guardian.method)}
                      version={signatures.guardian.version}
                      signatureDataUrl={signatures.guardian.signatureDataUrl}
                      signatureSha256={signatures.guardian.signatureSha256}
                      contentSha256={signatures.guardian.contentSha256}
                      labels={{
                        previewAlt: sigLabels.previewAlt,
                        imageHash: sigLabels.imageHash,
                        contentHash: sigLabels.contentHash,
                        version: sigLabels.version,
                      }}
                    />
                    <details className="pt-1">
                      <summary className="cursor-pointer text-xs font-medium text-ink-600 underline underline-offset-2">
                        {m.noteDetail.reSignToggle}
                      </summary>
                      <GuardianSignatureForm
                        idPrefix={`session-guardian-re-${detail.appointment.id}`}
                        extraFields={{
                          signer_kind: "guardian",
                          supersedes_id: signatures.guardian.id,
                        }}
                        action={boundSignAction}
                        labels={{
                          signerLabel: sigLabels.signerLabel,
                          signerPlaceholder: m.noteDetail.guardianSignerPlaceholder,
                          padLabel: sigLabels.padLabel,
                          padHint: sigLabels.padHint,
                          clear: sigLabels.clear,
                          submit: sigLabels.button,
                          requiredError: sigLabels.requiredError,
                        }}
                      />
                    </details>
                  </div>
                ) : (
                  <div className="mt-2">
                    <Badge variant="warning">{m.noteDetail.notSignedYet}</Badge>
                    <GuardianSignatureForm
                      idPrefix={`session-guardian-${detail.appointment.id}`}
                      extraFields={{ signer_kind: "guardian" }}
                      action={boundSignAction}
                      labels={{
                        signerLabel: sigLabels.signerLabel,
                        signerPlaceholder: m.noteDetail.guardianSignerPlaceholder,
                        padLabel: sigLabels.padLabel,
                        padHint: sigLabels.padHint,
                        clear: sigLabels.clear,
                        submit: sigLabels.button,
                        requiredError: sigLabels.requiredError,
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
