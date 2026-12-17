import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppointmentList } from "@/components/appointment-list";
import { NoteStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { getClientDetail, getClientGoalProgress } from "@/lib/data";
import { goalProgressSeries, type GoalSeries } from "@/lib/intelligence-rules";
import { ageFromBirthDate, formatBirthDate, formatDateWithYear } from "@/lib/format";
import { formatMessage, type Messages } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { canManageClients } from "@/lib/validation";

// AI-05 goal trend sparkline: one bar per approved note score, scaled to the series max.
function GoalTrendBars({ series }: { series: GoalSeries }) {
  const maxScore = Math.max(...series.points.map((point) => point.score), 1);
  const width = 120 / series.points.length;
  return (
    <svg viewBox="0 0 120 24" className="h-6 w-full max-w-40" role="presentation">
      {series.points.map((point, index) => {
        const barHeight = Math.max((point.score / maxScore) * 20, 2);
        return (
          <rect
            key={`${point.date}-${index}`}
            x={index * width + 2}
            y={22 - barHeight}
            width={Math.max(width - 4, 2)}
            height={barHeight}
            rx={2}
            className="fill-sage-600"
          />
        );
      })}
    </svg>
  );
}

function goalTrendLabel(trend: GoalSeries["trend"], m: Messages) {
  return m.reports.goalTrend[`trend${trend.charAt(0).toUpperCase()}${trend.slice(1)}` as keyof typeof m.reports.goalTrend];
}


export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.clientDetail.metaTitle };
}

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { locale, messages: m } = await getRequestMessages();
  const { id } = await params;
  const client = await getClientDetail(session, id);
  if (!client) notFound();
  const goalEntries = await getClientGoalProgress(session, id);
  const goalSeries = goalProgressSeries(goalEntries);

  const canWriteNotes = session.role !== "guardian";
  const canManage = canManageClients(session.role);

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/clients"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {m.clientDetail.back}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-bold text-ink-900">{client.name}</h1>
          <Badge variant={client.status === "active" ? "success" : "neutral"}>
            {m.status.client[client.status as keyof typeof m.status.client] ?? client.status}
          </Badge>
          <span className="text-base text-ink-700">
            {formatMessage(m.clients.ageLabel, { age: ageFromBirthDate(client.birthDate) })} · {formatBirthDate(client.birthDate, locale)}
          </span>
          {canManage ? (
            <Button asChild variant="outline" className="w-full sm:ml-auto sm:w-auto">
              <Link href={`/clients/${client.id}/edit`}>{m.clientDetail.edit}</Link>
            </Button>
          ) : null}
          {session.role !== "guardian" ? (
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link href={`/clients/${client.id}/voucher`}>{m.clientDetail.voucher}</Link>
            </Button>
          ) : null}
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href={`/consent/${client.id}/privacy`}>{m.clientDetail.consent}</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{m.clientDetail.basicInfo}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <dt className="text-ink-700">{m.clientDetail.therapist}</dt>
              <dd className="font-medium text-ink-900">{client.therapistName ?? m.clients.unassigned}</dd>
              <dt className="text-ink-700">{m.clientDetail.birthDate}</dt>
              <dd className="font-medium tabular-nums text-ink-900">{formatBirthDate(client.birthDate, locale)}</dd>
              <dt className="text-ink-700">{m.clientDetail.gender}</dt>
              <dd className="font-medium text-ink-900">
                {client.gender
                  ? m.genders[client.gender as keyof typeof m.genders] ?? client.gender
                  : m.clientDetail.notRecorded}
              </dd>
              <dt className="text-ink-700">{m.clientDetail.referral}</dt>
              <dd className="font-medium text-ink-900">{client.referralSource ?? m.clientDetail.notRecorded}</dd>
              <dt className="text-ink-700">{m.clientDetail.memo}</dt>
              <dd className="col-span-2 whitespace-pre-wrap break-words font-medium text-ink-900">
                {client.memo ?? m.clientDetail.none}
              </dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{m.clientDetail.guardiansTitle}</CardTitle>
            <CardDescription>{m.clientDetail.guardiansDesc}</CardDescription>
          </CardHeader>
          <CardContent>
            {client.guardians.length === 0 ? (
              <div className="rounded-xl border border-dashed border-ivory-300 bg-ivory-100/60 px-4 py-8 text-center">
                <p className="text-base text-ink-700">{m.clientDetail.noGuardians}</p>
                {canManage ? (
                  <Button asChild variant="outline" size="sm" className="mt-4">
                    <Link href={`/clients/${client.id}/edit`}>{m.clientDetail.linkGuardian}</Link>
                  </Button>
                ) : null}
              </div>
            ) : (
              <ul className="divide-y divide-ivory-200">
                {client.guardians.map((guardian) => (
                  <li key={guardian.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink-900">{guardian.name}</span>
                      <Badge variant="neutral">
                        {m.relations[guardian.role as keyof typeof m.relations] ?? guardian.role}
                      </Badge>
                      {guardian.isPayer ? <Badge variant="default">{m.clientDetail.payer}</Badge> : null}
                      {guardian.isSigner ? <Badge variant="default">{m.clientDetail.signer}</Badge> : null}
                      {guardian.isNotifier ? <Badge variant="default">{m.clientDetail.notifier}</Badge> : null}
                      {guardian.isLegalRep ? <Badge variant="default">{m.clientDetail.legalRep}</Badge> : null}
                      {canManage ? (
                        <Link
                          href={`/guardians/${guardian.id}/edit`}
                          className="ml-auto inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline"
                        >
                          {m.clientDetail.guardianEdit}
                        </Link>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-ink-700">
                      {guardian.phone ?? m.clientDetail.noContact} · {m.clientDetail.reportView}{" "}
                      {guardian.canViewReport ? m.clientDetail.reportAllowed : m.clientDetail.reportDenied}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{m.clientDetail.appointmentsTitle}</CardTitle>
          <CardDescription>{m.clientDetail.appointmentsDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <AppointmentList items={client.appointments} canWriteNotes={canWriteNotes} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{m.reports.goalTrend.title}</CardTitle>
          <CardDescription>{m.reports.goalTrend.desc}</CardDescription>
        </CardHeader>
        <CardContent>
          {goalSeries.length === 0 ? (
            <p className="py-10 text-center text-base text-ink-700">{m.reports.goalTrend.noData}</p>
          ) : (
            <ul className="divide-y divide-ivory-200">
              {goalSeries.map((series) => (
                <li key={series.goalId} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="w-24 shrink-0 font-semibold text-ink-900">{series.goalId}</span>
                  <GoalTrendBars series={series} />
                  <span className="text-sm text-ink-700">
                    {m.reports.goalTrend.latest}: <span className="font-semibold tabular-nums text-ink-900">{series.latest ?? "—"}</span>
                  </span>
                  <Badge variant={series.trend === "up" ? "success" : series.trend === "down" ? "warning" : "neutral"}>
                    {goalTrendLabel(series.trend, m)}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
          <CardHeader>
            <CardTitle>{m.clientDetail.notesTitle}</CardTitle>
            <CardDescription>{m.clientDetail.notesDesc}</CardDescription>
          </CardHeader>
        <CardContent>
          {client.notes.length === 0 ? (
            <p className="py-10 text-center text-base text-ink-700">{m.clientDetail.noNotes}</p>
          ) : (
            <ul className="divide-y divide-ivory-200">
              {client.notes.map((note) => (
                <li key={note.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink-900">
                        {formatDateWithYear(note.startAt, locale)}
                      </span>
                      <Badge variant="neutral">v{note.version}</Badge>
                      <NoteStatusBadge status={note.status} />
                    </div>
                    {canWriteNotes ? (
                      <Link
                        href={`/notes/${note.appointmentId}`}
                        className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline"
                      >
                        {m.clientDetail.viewNote}
                      </Link>
                    ) : null}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-ink-700">{note.preview}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
