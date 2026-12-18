import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusMessage } from "@/components/status-message";
import { StepProcessBanner } from "@/components/step-process-banner";
import { requireSession } from "@/lib/auth";
import { getRequestMessages } from "@/lib/i18n/server";
import { PLAN_ORDER, PLAN_RULES, type PlanCode } from "@/lib/saas-rules";
import { getSubscriptionView } from "@/lib/saas";
import { confirmSecurityDocAction, changePlanAction } from "./actions";

export const metadata: Metadata = { title: "구독·요금제" };

const DOC_LABELS: Record<string, string> = {
  privacy_policy: "개인정보처리방침",
  subcontract: "위탁운영 계약",
  access_control: "접근통제 점검",
  retention: "보관·파기 정책",
  incident_response: "사고 대응 절차",
};

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const session = await requireSession();
  if (session.role !== "owner") redirect("/");
  const { messages: m } = await getRequestMessages();
  const params = await searchParams;
  const view = await getSubscriptionView(session);
  const t = m.billing;

  const usageLine = (label: string, current: number, limit: number | null) =>
    limit === null ? `${label}: ${current} / ∞` : `${label}: ${current} / ${limit}`;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink-900">{t.title}</h1>
        <p className="mt-1 text-base text-ink-700">{t.intro}</p>
      </div>

      <StepProcessBanner
        ariaLabel={t.process.ariaLabel}
        steps={[t.process.step1, t.process.step2, t.process.step3]}
      />

      {params.saved === "plan" ? <StatusMessage tone="success">{t.savedPlan}</StatusMessage> : null}
      {params.saved === "doc" ? <StatusMessage tone="success">{t.savedDoc}</StatusMessage> : null}
      {params.error ? <StatusMessage tone="error">{String(params.error)}</StatusMessage> : null}

      <Card>
        <CardHeader>
          <CardTitle>{t.currentPlan}</CardTitle>
          <CardDescription>
            {t.planStatus}: {view.status} · {t.billingProvider}: {view.billingProvider}
            {view.trialEndsAt ? ` · ${t.trialEnds}: ${view.trialEndsAt.slice(0, 10)}` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2">
            <p>{usageLine(t.childrenUsage, view.usage.children, view.limits.maxChildren)}</p>
            <p>{usageLine(t.staffUsage, view.usage.staff, view.limits.maxStaff)}</p>
            <p>{t.aiMinutes}: {view.limits.aiMinutes ?? "∞"}</p>
          </div>
          {!view.childCheck.allowed || !view.staffCheck.allowed ? (
            <Badge variant="danger">{t.limitReached}</Badge>
          ) : (
            <Badge variant="success">{t.limitOk}</Badge>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.changePlan}</CardTitle>
          <CardDescription>{t.changePlanIntro}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            {PLAN_ORDER.map((code: PlanCode) => {
              const rule = PLAN_RULES[code];
              const current = view.planCode === code;
              return (
                <div
                  key={code}
                  className={`rounded-xl border p-5 transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-soft ${
                    current ? "border-sage-400 bg-sage-25" : "border-ivory-300 bg-white hover:border-sage-300"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-ink-900">{code}</p>
                    {current ? <Badge variant="success">{t.currentBadge}</Badge> : null}
                  </div>
                  <p className="mt-1 text-sm text-ink-700">
                    {t.childrenUsage}: {rule.maxChildren ?? "∞"} · {t.staffUsage}: {rule.maxStaff ?? "∞"} · {t.aiMinutes}: {rule.aiMinutes ?? "∞"}
                  </p>
                  {!current ? (
                    <form action={changePlanAction} className="mt-3">
                      <input type="hidden" name="plan" value={code} />
                      <Button type="submit" size="sm" variant="outline">{t.switchTo}</Button>
                    </form>
                  ) : null}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.securityDocs}</CardTitle>
          <CardDescription>{t.securityDocsIntro}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-ivory-200">
            {view.securityDocs.length === 0 ? <li className="py-2 text-sm text-ink-700">{t.noDocs}</li> : null}
            {view.securityDocs.map((doc) => (
              <li key={doc.docType} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="text-sm font-medium text-ink-900">{DOC_LABELS[doc.docType] ?? doc.docType}</span>
                <span className="flex items-center gap-2">
                  <Badge variant={doc.status === "confirmed" ? "success" : "neutral"}>
                    {doc.status === "confirmed" ? t.docConfirmed : t.docPending}
                  </Badge>
                  {doc.status !== "confirmed" ? (
                    <form action={confirmSecurityDocAction}>
                      <input type="hidden" name="docType" value={doc.docType} />
                      <Button type="submit" size="sm" variant="outline">{t.docConfirm}</Button>
                    </form>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
