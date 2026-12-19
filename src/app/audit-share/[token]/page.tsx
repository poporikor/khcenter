import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { lookupAuditShareLink } from "@/lib/audit-package";
import { readSnapshotMunicipalityMeta } from "@/lib/audit-templates";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "점검관 읽기전용 감사 자료 (AU-10)" };

export default async function AuditSharePublicPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await lookupAuditShareLink(token);

  if (result.linkStatus !== "active") {
    const title =
      result.linkStatus === "expired"
        ? "열람 기간이 만료된 링크입니다 (403)"
        : result.linkStatus === "revoked"
          ? "기관장이 폐기한 링크입니다 (403)"
          : "유효하지 않은 감사 링크입니다 (404)";
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <Card>
          <CardHeader>
            <CardTitle>{title}</CardTitle>
            <CardDescription>
              제공기관에 새 기간제 읽기전용 감사 링크 발급을 요청해 주세요.
            </CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  const meta = readSnapshotMunicipalityMeta(result.summarySnapshot);

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">읽기전용 점검관 열람 링크 (AU-10)</Badge>
          <Badge variant="neutral">
            {meta.municipality_label} ({meta.guideline_year})
          </Badge>
        </div>
        <h1 className="font-display text-2xl font-bold text-ink-900">{result.packageTitle}</h1>
        <p className="text-sm text-ink-700">
          근거 법령: {meta.law_source}
        </p>
        <p className="text-sm text-ink-700">
          용도: {result.label} · 기간: {result.periodStart} ~ {result.periodEnd} · 만료:{" "}
          {result.expiresAt ? result.expiresAt.toISOString().slice(0, 10) : "-"} · 누적 열람{" "}
          {result.accessCount}회
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>점검 요약 스냅샷</CardTitle>
          <CardDescription>
            본 화면은 패키지 생성 시점의 불변 스냅샷이며 모든 열람 시각이 기관 감사로그에 기록됩니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-3 rounded-xl border border-ivory-200 bg-sage-25 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold text-ink-500">관할 지자체</dt>
              <dd className="font-semibold text-ink-900">
                {meta.municipality_label} ({meta.guideline_year}년 기준)
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-500">근거 법령</dt>
              <dd className="font-semibold text-ink-900">{meta.law_source}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-500">점검 기준</dt>
              <dd className="text-ink-900">{meta.guideline_title}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-500">미완료 항목</dt>
              <dd className="font-semibold tabular-nums text-ink-900">{result.missingCount}건</dd>
            </div>
          </dl>
          <pre className="overflow-x-auto rounded-xl border border-ivory-300 bg-ivory-100 p-4 text-xs text-ink-900">
            {JSON.stringify(result.summarySnapshot, null, 2)}
          </pre>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>수록 파일 목차 ({result.manifest.length}건)</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-ivory-200 text-sm">
            {result.manifest.map((f) => (
              <li key={f.path} className="flex items-center justify-between gap-2 py-2">
                <span className="font-mono text-xs text-ink-900">{f.path}</span>
                <span className="text-xs tabular-nums text-ink-700">
                  {f.bytes.toLocaleString("ko-KR")} B
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </main>
  );
}
