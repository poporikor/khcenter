import { Badge } from "@/components/ui/badge";
import type { AppointmentStatus, NoteStatus } from "@/lib/data";
import { APPOINTMENT_STATUS_STYLE, NOTE_STATUS_STYLE } from "@/lib/format";

const APPOINTMENT_VARIANT = {
  scheduled: "info",
  done: "success",
  no_show: "danger",
  canceled: "neutral",
} as const;

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  const style = APPOINTMENT_STATUS_STYLE[status];
  return (
    <Badge variant={APPOINTMENT_VARIANT[status]}>
      <span aria-hidden>{style.symbol}</span>
      {style.label}
    </Badge>
  );
}

export function NoteStatusBadge({ status }: { status: NoteStatus }) {
  const style = NOTE_STATUS_STYLE[status];
  return (
    <Badge variant={status === "approved" ? "success" : status === "review" ? "info" : "warning"}>
      <span aria-hidden>{style.symbol}</span>
      {style.label}
    </Badge>
  );
}
