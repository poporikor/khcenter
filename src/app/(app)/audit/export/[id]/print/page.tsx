import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/app/(app)/notes/[appointmentId]/print/print-button";
import { readSnapshotMunicipalityMeta } from "@/lib/audit-templates";
import { requireManager } from "@/lib/auth";
import { withSession } from "@/lib/db";
import { isUuid } from "@/lib/validation";

export const metadata: Metadata = { title: "지도점검 감사 패키지 목차 인쇄" };

export default async function AuditExportPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireManager();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const pkg = await withSession(session, async (db) => {
    const res = await db.query<{
      id: string;
      title: string;
      template_code: string;
      period_start: string;
      period_end: string;
      missing_count: number;
      summary_snapshot: Record<string, unknown>;
      manifest: { path: string; bytes: number }[];
      sha256: string | null;
      generated_at: Date | null;
      requested_by_name: string;
    }>(
      `SELECT p.id, p.title, p.template_code,
              to_char(p.period_start, 'YYYY-MM-DD') AS period_start,
              to_char(p.period_end, 'YYYY-MM-DD') AS period_end,
              p.missing_count, p.summary_snapshot, p.manifest, p.sha256,
              p.generated_at, u.name AS requested_by_name
       FROM audit_export_packages p
       JOIN users u ON u.id = p.requested_by AND u.tenant_id = p.tenant_id
       WHERE p.id = $1 AND p.tenant_id = $2`,
      [id, session.tenantId],
    );
    return res.rows[0] ?? null;
  });

  if (!pkg) notFound();
  const manifest = Array.isArray(pkg.manifest) ? pkg.manifest : [];
  const meta = readSnapshotMunicipalityMeta(pkg.summary_snapshot, pkg.template_code);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/audit?tab=overview"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          ← 지도점검·감사 패키지로 돌아가기
        </Link>
        <PrintButton />
      </div>

      <article className="mx-auto max-w-3xl rounded-2xl border border-ivory-300 bg-white p-6 sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0">
        <p className="text-sm font-semibold text-ink-700">
          {meta.law_source} · [별표 2] 장부 비치 목차 (가~자)
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-ink-900">{pkg.title}</h1>

        <dl className="mt-5 grid grid-cols-[7.5rem_1fr] gap-y-2 border-y border-ink-900/20 py-4 text-sm">
          <dt className="font-semibold text-ink-700">관할 지자체</dt>
          <dd className="text-ink-900">
            {meta.municipality_label} ({meta.guideline_year}년 기준)
          </dd>
          <dt className="font-semibold text-ink-700">근거 법령</dt>
          <dd className="text-ink-900">{meta.law_source}</dd>
          <dt className="font-semibold text-ink-700">점검 대상 기간</dt>
          <dd className="tabular-nums text-ink-900">
            {pkg.period_start} ~ {pkg.period_end}
          </dd>
          <dt className="font-semibold text-ink-700">생성 시각</dt>
          <dd className="tabular-nums text-ink-900">
            {pkg.generated_at ? pkg.generated_at.toISOString() : "-"}
          </dd>
          <dt className="font-semibold text-ink-700">생성 담당자</dt>
          <dd className="text-ink-900">{pkg.requested_by_name}</dd>
          <dt className="font-semibold text-ink-700">미완료 항목</dt>
          <dd className="font-semibold tabular-nums text-ink-900">{pkg.missing_count}건</dd>
          <dt className="font-semibold text-ink-700">무결성 해시</dt>
          <dd className="break-all font-mono text-xs text-ink-900">{pkg.sha256 ?? "-"}</dd>
        </dl>

        <h2 className="mt-6 text-base font-bold text-ink-900">패키지 수록 파일 목록 ({manifest.length}건)</h2>
        <table className="mt-2 w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-ink-900/30">
              <th className="py-2 pr-3 font-semibold">#</th>
              <th className="py-2 pr-3 font-semibold">별표 2 폴더 / 파일명</th>
              <th className="py-2 text-right font-semibold">크기(Bytes)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200 tabular-nums">
            {manifest.map((file, idx) => (
              <tr key={file.path}>
                <td className="py-1.5 pr-3">{idx + 1}</td>
                <td className="py-1.5 pr-3 font-mono">{file.path}</td>
                <td className="py-1.5 text-right">{file.bytes.toLocaleString("ko-KR")}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-10 grid grid-cols-2 gap-8 break-inside-avoid text-sm text-ink-700">
          <div className="border-t border-ink-900 pt-2">작성자 확인 (서명/인)</div>
          <div className="border-t border-ink-900 pt-2">제공기관장 확인 (서명/인)</div>
        </div>
      </article>
    </div>
  );
}
