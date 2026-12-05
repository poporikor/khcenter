import { AppointmentList } from "@/components/appointment-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { getScheduledRange, type Appointment } from "@/lib/data";
import { formatDateWithYear, kstDateKey } from "@/lib/format";

export const metadata = { title: "일정" };

export default async function SchedulePage() {
  const session = await requireSession();
  const items = await getScheduledRange(session);

  const groups = new Map<string, { date: Date; items: Appointment[] }>();
  for (const item of items) {
    const key = kstDateKey(item.startAt);
    const group = groups.get(key) ?? { date: item.startAt, items: [] };
    group.items.push(item);
    groups.set(key, group);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink-900">일정</h1>
        <p className="mt-1 text-sm text-ink-700">오늘부터 7일간의 회기입니다.</p>
      </div>

      {groups.size === 0 ? (
        <Card>
          <CardContent>
            <p className="py-10 text-center text-sm text-ink-700">이번 주 예정된 회기가 없습니다.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {[...groups.values()].map((group) => (
            <Card key={kstDateKey(group.date)}>
              <CardHeader>
                <CardTitle>{formatDateWithYear(group.date)}</CardTitle>
              </CardHeader>
              <CardContent>
                <AppointmentList
                  items={group.items}
                  canWriteNotes={session.role !== "guardian"}
                  emptyMessage="이 날짜에 회기가 없습니다."
                />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
