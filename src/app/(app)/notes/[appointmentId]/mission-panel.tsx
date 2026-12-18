import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Messages } from "@/lib/i18n";
import type { MissionSuggestion } from "@/lib/mission-rules";
import type { PlayMissionRow } from "@/lib/missions";
import { createMissionAction, missionTransitionAction } from "./actions";

const STATUS_VARIANT: Record<string, "neutral" | "success" | "warning" | "info"> = {
  draft: "neutral",
  approved: "info",
  sent: "warning",
  done: "success",
  skipped: "neutral",
};

export function MissionPanel({
  appointmentId,
  clientId,
  canApprove,
  missions,
  suggestions,
  m,
}: {
  appointmentId: string;
  clientId: string;
  canApprove: boolean;
  missions: PlayMissionRow[];
  suggestions: MissionSuggestion[];
  m: Messages;
}) {
  const t = m.reports.mission;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.title}</CardTitle>
        <CardDescription>{t.desc}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {missions.length > 0 ? (
          <ul className="space-y-2">
            {missions.map((mission) => (
              <li key={mission.id} className="rounded-lg border border-ivory-300 bg-ivory-100 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink-900">{mission.title}</span>
                  <Badge variant={STATUS_VARIANT[mission.status] ?? "neutral"}>
                    {t.status[mission.status]}
                  </Badge>
                  <span className="text-xs text-ink-700">
                    {formatMessageMinutes(mission.duration_minutes, t.minutes)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-ink-700">{mission.instruction}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {canApprove && mission.status === "draft" ? (
                    <form action={missionTransitionAction.bind(null, appointmentId, mission.id, "approve")}>
                      <button className="min-h-9 rounded-lg bg-sage-600 px-3 text-sm font-semibold text-white">
                        {t.approve}
                      </button>
                    </form>
                  ) : null}
                  {canApprove && mission.status === "approved" ? (
                    <form action={missionTransitionAction.bind(null, appointmentId, mission.id, "send")}>
                      <button className="min-h-9 rounded-lg bg-sage-600 px-3 text-sm font-semibold text-white">
                        {t.send}
                      </button>
                    </form>
                  ) : null}
                  {mission.status === "sent" ? (
                    <form action={missionTransitionAction.bind(null, appointmentId, mission.id, "done")}>
                      <button className="min-h-9 rounded-lg bg-sage-600 px-3 text-sm font-semibold text-white">
                        {t.done}
                      </button>
                    </form>
                  ) : null}
                  {mission.status !== "done" && mission.status !== "skipped" ? (
                    <form action={missionTransitionAction.bind(null, appointmentId, mission.id, "skip")}>
                      <button className="min-h-9 rounded-lg border border-ivory-300 px-3 text-sm font-semibold text-ink-700">
                        {t.skip}
                      </button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-700">{t.empty}</p>
        )}

        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink-900">{t.suggestTitle}</p>
          <ul className="space-y-2">
            {suggestions.map((suggestion) => (
              <li key={suggestion.title} className="rounded-lg border border-ivory-300 p-3">
                <p className="text-sm font-medium text-ink-900">
                  {suggestion.title} · {formatMessageMinutes(suggestion.durationMinutes, t.minutes)}
                </p>
                <p className="text-sm text-ink-700">{suggestion.instruction}</p>
                <form action={createMissionAction.bind(null, appointmentId, clientId)} className="mt-2">
                  <input type="hidden" name="title" value={suggestion.title} />
                  <input type="hidden" name="instruction" value={suggestion.instruction} />
                  <input type="hidden" name="domain" value={suggestion.domain} />
                  <input type="hidden" name="duration_minutes" value={suggestion.durationMinutes} />
                  <button className="min-h-9 rounded-lg border border-sage-600 px-3 text-sm font-semibold text-sage-600">
                    {t.add}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

function formatMessageMinutes(minutes: number, template: string) {
  return template.replace("{count}", String(minutes));
}
