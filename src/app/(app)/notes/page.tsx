import Link from "next/link";
import { AppointmentList } from "@/components/appointment-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { getMissingNotes, getRecentSessions } from "@/lib/data";

export const metadata = { title: "일지" };

export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ missing?: string }>;
}) {
  const session = await requireSession();
  const params = await searchParams;
  const missingOnly = params.missing === "1";
  const items = missingOnly ? await getMissingNotes(session) : await getRecentSessions(session);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink-900">일지</h1>
        <p className="mt-1 text-base text-ink-700">
          끝난 회기의 일지를 확인하고, 아직 쓰지 않은 일지를 바로 작성합니다.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link
          href="/notes"
          aria-current={!missingOnly ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${
            !missingOnly ? "bg-sage-100 text-sage-700" : "bg-white text-ink-700"
          }`}
        >
          최근 일지
        </Link>
        <Link
          href="/notes?missing=1"
          aria-current={missingOnly ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${
            missingOnly ? "bg-sage-100 text-sage-700" : "bg-white text-ink-700"
          }`}
        >
          미작성 일지
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{missingOnly ? "미작성 일지" : "최근 회기 일지"}</CardTitle>
        </CardHeader>
        <CardContent>
          <AppointmentList
            items={items}
            canWriteNotes={session.role !== "guardian"}
            showDate
            emptyMessage={missingOnly ? "밀린 일지가 없습니다." : "끝난 회기가 없습니다."}
          />
        </CardContent>
      </Card>
    </div>
  );
}
