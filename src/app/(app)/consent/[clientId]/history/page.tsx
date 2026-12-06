import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { consentTypeLabel, DRAFT_NOTICE, getConsentPageData, recordStatus, signMethodText } from "@/lib/consent";
import { formatDateWithYear, formatTime } from "@/lib/format";
import { isUuid } from "@/lib/validation";

export const metadata = { title: "동의 이력" };
export const dynamic = "force-dynamic";

const crumb =
  "inline-flex min-h-11 items-center text-base font-semibold text-sage-700 underline underline-offset-4";

export default async function ConsentHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireSession();
  const { clientId } = await params;
  const { saved } = await searchParams;
  if (!isUuid(clientId)) notFound();

  const page = await getConsentPageData(session, clientId);
  if (!page) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href={`/clients/${page.client.id}`} className={crumb}>
          {page.client.name}
        </Link>
        <span aria-hidden="true" className="text-ink-700">/</span>
        <Link href={`/consent/${page.client.id}/privacy`} className={crumb}>
          동의서 화면
        </Link>
      </div>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="warning">{DRAFT_NOTICE}</Badge>
          <span className="text-base text-ink-700">
            {page.client.name} · 만 {page.client.age}세 · {page.records.length}건
          </span>
        </div>
        <h1 className="font-display text-3xl leading-tight font-bold text-ink-900">동의 이력</h1>
        <p className="text-base text-ink-700">
          서명자·시점·버전과 서명 당시 문구를 확인합니다. 기록은 수정하거나 삭제할 수 없습니다.
        </p>
      </header>

      {saved ? (
        <StatusMessage tone="success">
          {saved === "revoke" ? "철회를 기록했습니다." : "서명을 저장했습니다."}
        </StatusMessage>
      ) : null}

      {page.records.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-base text-ink-700">
            <p>아직 서명한 동의서가 없습니다.</p>
            <Link href={`/consent/${page.client.id}/privacy`} className={crumb}>
              동의서 화면으로 가기
            </Link>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-4">
          {page.records.map((record) => {
            const status = recordStatus(record, page.records, page.documents);
            return (
              <li key={record.id}>
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>{consentTypeLabel(record.type)}</CardTitle>
                      <Badge variant={status.variant}>{status.label}</Badge>
                      <Badge variant="neutral">문서 버전 {record.docVersion}</Badge>
                    </div>
                    <CardDescription className="text-base">
                      서명자 {record.signedName} · {formatDateWithYear(record.signedAt)}{" "}
                      {formatTime(record.signedAt)}
                      <br />
                      {signMethodText(record)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <details className="rounded-xl border border-ivory-300 bg-ivory-100/60 px-4 py-2">
                      <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold text-ink-900">
                        서명 당시 문구 보기
                      </summary>
                      <p className="mt-2 whitespace-pre-wrap pb-3 text-base leading-relaxed text-ink-900">
                        {record.signedText}
                      </p>
                    </details>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
