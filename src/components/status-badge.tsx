import { Badge } from "@/components/ui/badge";
import type { AppointmentStatus, NoteStatus } from "@/lib/data";
import { APPOINTMENT_STATUS_STYLE, NOTE_STATUS_STYLE } from "@/lib/format";
import { getRequestMessages } from "@/lib/i18n/server";

const APPOINTMENT_VARIANT = {
  scheduled: "info",
  done: "success",
  no_show: "danger",
  canceled: "neutral",
} as const;

export async function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  const { messages } = await getRequestMessages();
  const style = APPOINTMENT_STATUS_STYLE[status];
  return (
    <Badge variant={APPOINTMENT_VARIANT[status]}>
      <span aria-hidden>{style.symbol}</span>
      {messages.status.appointment[status]}
    </Badge>
  );
}

export async function NoteStatusBadge({ status }: { status: NoteStatus }) {
  const { messages } = await getRequestMessages();
  const style = NOTE_STATUS_STYLE[status];
  return (
    <Badge variant={status === "approved" ? "success" : status === "review" ? "info" : "warning"}>
      <span aria-hidden>{style.symbol}</span>
      {messages.status.note[status]}
    </Badge>
  );
}
