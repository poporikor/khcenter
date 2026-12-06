import Link from "next/link";
import { notFound } from "next/navigation";
import { signConsent } from "@/app/(app)/consent/actions";
import { ConsentForm } from "@/app/(app)/consent/[clientId]/[type]/consent-form";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import {
  CONSENT_TYPES,
  DRAFT_BANNER,
  DRAFT_NOTICE,
  getConsentPageData,
  isConsentType,
  latestRecord,
  signMethodText,
} from "@/lib/consent";
import { formatDateWithYear, formatTime } from "@/lib/format";
import { isUuid } from "@/lib/validation";

export const metadata = { title: "동의서" };
export const dynamic = "force-dynamic";

const crumb =
  "inline-flex min-h-11 items-center text-base font-semibold text-sage-700 underline underline-offset-4";

export default async function ConsentStepPage({
  params,
}: {
  params: Promise<{ clientId: string; type: string }>;
}) {
  const session = await requireSession();
  const { clientId, type } = await params;
  if (!isUuid(clientId) || !isConsentType(type)) notFound();

  const page = await getConsentPageData(session, clientId);
  if (!page) notFound();

  const item = CONSENT_TYPES.find((entry) => entry.type === type)!;
  const document = page.documents.find((entry) => entry.type === type);
  const latest = latestRecord(page.records, type);
  const signed = latest?.action === "sign" ? latest : undefined;
  const isGuardian = session.role === "guardian";
  const isTherapist = session.role === "therapist";
  const notApplicable = type === "legal_rep" && !page.client.under14;
  const canSign = Boolean(document) && !notApplicable && !isTherapist && page.signers.length > 0;
  // CO-06 재동의 안내. 보호자 로그인은 본인만 보이므로 지정 변경은 직원 화면에서만 판단한다.
  const reconsent = !signed
    ? null
    : document && signed.documentId !== document.id
      ? "동의 문구가 새 버전으로 바뀌었습니다. 다시 동의해 주세요."
      : !isGuardian && !page.signers.some((signer) => signer.id === signed.guardianId)
        ? "서명자의 서명 자격이 바뀌었습니다. 다시 동의를 받아 주세요."
        : null;
  const formProps = { staffName: isGuardian ? null : session.name, signers: page.signers };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href={`/clients/${page.client.id}`} className={crumb}>
          {page.client.name}
        </Link>
        <span aria-hidden="true" className="text-ink-700">/</span>
        <Link href={`/consent/${page.client.id}/history`} className={crumb}>
          동의 이력
        </Link>
      </div>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="warning">{DRAFT_NOTICE}</Badge>
          <span className="text-base text-ink-700">
            {page.client.name} · 만 {page.client.age}세
          </span>
        </div>
        <h1 className="font-display text-3xl leading-tight font-bold text-ink-900">{item.title}</h1>
        <p className="text-base text-ink-700">
          {item.label} ({item.requirement} · 구분 확정 전).{" "}
          {isTherapist ? "치료사는 열람만 할 수 있습니다." : "보호자 본인이 서명합니다."}
        </p>
      </header>

      <StatusMessage tone="info">{DRAFT_BANNER}</StatusMessage>

      <nav aria-label="동의 항목" className="flex flex-wrap gap-2">
        {CONSENT_TYPES.filter((entry) => entry.type !== "legal_rep" || page.client.under14).map((entry) => {
          const active = entry.type === type;
          return (
            <Link
              key={entry.type}
              href={`/consent/${page.client.id}/${entry.type}`}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-base font-semibold ${
                active
                  ? "border-sage-600 bg-sage-100 text-sage-800"
                  : "border-ivory-300 bg-white text-ink-700 hover:bg-sage-50"
              }`}
            >
              {entry.label}
            </Link>
          );
        })}
      </nav>

      {document ? (
        <Card>
          <CardHeader>
            <CardTitle>{document.title}</CardTitle>
            <CardDescription className="text-base">문서 버전 {document.docVersion}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-base leading-relaxed text-ink-900">{document.body}</p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-10 text-center text-base text-ink-700">
            이 항목의 동의 문구가 아직 준비되지 않았습니다. 센터에 문의해 주세요.
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>서명 상태</CardTitle>
          <CardDescription className="text-base">
            서명 기록은 수정·삭제할 수 없고, 바뀔 때마다 이력에 새로 남습니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-base text-ink-900">
          {latest ? (
            <>
              <p>
                <Badge variant={signed ? "success" : "danger"}>{signed ? "서명 완료" : "철회됨"}</Badge>{" "}
                {latest.signedName} · {formatDateWithYear(latest.signedAt)} {formatTime(latest.signedAt)} · 버전{" "}
                {latest.docVersion}
              </p>
              <p className="text-ink-700">{signMethodText(latest)}</p>
            </>
          ) : (
            <p className="text-ink-700">아직 서명하지 않았습니다.</p>
          )}
        </CardContent>
      </Card>

      {reconsent ? <StatusMessage tone="info">{reconsent}</StatusMessage> : null}

      {notApplicable ? (
        <StatusMessage tone="info">만 14세 이상은 법정대리인 확인 항목을 서명하지 않습니다.</StatusMessage>
      ) : null}

      {canSign && document ? (
        <Card>
          <CardHeader>
            <CardTitle>{signed ? "다시 서명하기" : "서명하기"}</CardTitle>
            <CardDescription className="text-base">
              {signed
                ? "다시 서명하면 새 서명으로 기록되고, 이전 서명은 이력에 그대로 남습니다."
                : "성명을 직접 입력하고 확인 항목에 체크한 뒤 저장해 주세요."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ConsentForm
              key={`sign-${type}`}
              intent="sign"
              action={signConsent.bind(null, page.client.id, type, "sign")}
              target={{ name: "document_id", value: document.id }}
              {...formProps}
            />
          </CardContent>
        </Card>
      ) : null}

      {canSign && signed ? (
        <details className="rounded-2xl border border-ivory-300 bg-white px-5 py-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold text-ink-900">
            이 동의 철회하기
          </summary>
          <div className="py-4">
            <ConsentForm
              key={`revoke-${type}`}
              intent="revoke"
              action={signConsent.bind(null, page.client.id, type, "revoke")}
              target={{ name: "record_id", value: signed.id }}
              {...formProps}
            />
          </div>
        </details>
      ) : null}

      {!canSign && !notApplicable && document ? (
        <StatusMessage tone="info">
          {isTherapist
            ? "치료사는 동의 상태를 열람만 할 수 있습니다."
            : page.client.under14
              ? "만 14세 미만은 법정대리인으로 표시된 보호자만 서명할 수 있습니다."
              : "서명 권한이 있는 보호자가 없습니다. 센터에 문의해 주세요."}
        </StatusMessage>
      ) : null}

      <div>
        <Button asChild variant="outline">
          <Link href={`/consent/${page.client.id}/history`}>동의 이력 보기</Link>
        </Button>
      </div>
    </div>
  );
}
