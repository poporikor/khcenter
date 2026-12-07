import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "./print-button";
import { StatusMessage } from "@/components/status-message";
import { requireSession } from "@/lib/auth";
import { getNoteDetail } from "@/lib/data";
import { formatDateWithYear, formatTime } from "@/lib/format";
import { noteSheetRows } from "@/lib/notes";
import { listServiceAreas } from "@/lib/services";

export const metadata = { title: "회기 일지 서식" };

export default async function NotePrintPage({ params }: { params: Promise<{ appointmentId: string }> }) {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/");

  const { appointmentId } = await params;
  const [detail, areas] = await Promise.all([getNoteDetail(session, appointmentId), listServiceAreas(session)]);
  if (!detail) notFound();
  const { appointment, note } = detail;

  const back = (
    <Link
      href={`/notes/${appointment.id}`}
      className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
    >
      회기 일지로 돌아가기
    </Link>
  );

  // Only approved notes become a document; drafts would print unreviewed text.
  if (note?.status !== "approved") {
    return (
      <div className="space-y-4">
        {back}
        <StatusMessage tone="info">승인된 일지만 서식으로 출력할 수 있습니다. 먼저 일지를 승인해 주세요.</StatusMessage>
      </div>
    );
  }

  const rows = noteSheetRows(note.content, (code) => areas.find((area) => area.code === code)?.label ?? code);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        {back}
        <PrintButton />
      </div>

      <article aria-labelledby="sheet-title" className="mx-auto max-w-3xl rounded-2xl border border-ivory-300 bg-white p-6 sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0">
        <p className="text-sm font-semibold text-sage-600">경희언어심리지원센터</p>
        <h1 id="sheet-title" className="mt-1 font-display text-2xl font-bold text-ink-900">회기 일지</h1>

        <dl className="mt-6 grid grid-cols-[6rem_1fr] gap-y-2 border-y border-ivory-300 py-4 text-base">
          <dt className="font-semibold text-ink-700">아동</dt>
          <dd>{appointment.clientName}</dd>
          <dt className="font-semibold text-ink-700">일시</dt>
          <dd>{formatDateWithYear(appointment.startAt)} {formatTime(appointment.startAt)}</dd>
          <dt className="font-semibold text-ink-700">담당 치료사</dt>
          <dd>{appointment.therapistName}{appointment.room ? ` · ${appointment.room}` : ""}</dd>
          <dt className="font-semibold text-ink-700">승인</dt>
          <dd>{note.approvedAt ? formatDateWithYear(note.approvedAt) : "—"} · v{note.version}</dd>
        </dl>

        <dl className="mt-6 space-y-5">
          {rows.map((row) => (
            <div key={row.label} className="break-inside-avoid">
              <dt className="text-sm font-semibold text-ink-700">{row.label}</dt>
              <dd className="mt-1 whitespace-pre-wrap text-base text-ink-900">{row.value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-12 grid grid-cols-2 gap-8 break-inside-avoid text-sm text-ink-700">
          {["담당 치료사", "원장"].map((who) => (
            <div key={who} className="border-t border-ink-900 pt-2">{who} (서명)</div>
          ))}
        </div>
      </article>
    </div>
  );
}
