import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isPinchZoomCookieAllowed, PINCH_ZOOM_COOKIE } from "@/lib/accessibility";
import { getActiveAuditTemplate } from "@/lib/audit-package";
import { requireSession } from "@/lib/auth";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { getPayrollSettingsData } from "@/lib/payroll";
import { getSubscriptionView } from "@/lib/saas";
import { listServiceProfiles } from "@/lib/service-profiles";
import { saveAuditTemplateAction } from "./actions";
import { AccessibilitySettings } from "./accessibility-settings";
import { MunicipalitySettingsForm } from "./municipality-settings";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.settingsPage.metaTitle };
}

export default async function SettingsPage() {
  const session = await requireSession();
  const [{ messages: m }, cookieStore] = await Promise.all([getRequestMessages(), cookies()]);
  const t = m.settingsPage;
  const initialPinchZoomAllowed = isPinchZoomCookieAllowed(cookieStore.get(PINCH_ZOOM_COOKIE)?.value);

  const isManagerOrOwner = session.role === "owner" || session.role === "manager";
  const isOwner = session.role === "owner";

  const [serviceProfiles, payrollData, subscriptionView, auditTemplateInfo] = await Promise.all([
    isManagerOrOwner ? listServiceProfiles(session) : Promise.resolve(null),
    isManagerOrOwner ? getPayrollSettingsData(session) : Promise.resolve(null),
    isOwner ? getSubscriptionView(session) : Promise.resolve(null),
    isManagerOrOwner ? getActiveAuditTemplate(session) : Promise.resolve(null),
  ]);

  const confirmedDocsCount = subscriptionView
    ? subscriptionView.securityDocs.filter((doc) => doc.status === "confirmed").length
    : 0;
  const totalDocsCount = subscriptionView ? subscriptionView.securityDocs.length : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">{t.title}</h1>
          <p className="mt-1 text-base text-ink-700">{t.intro}</p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-ivory-300 bg-white px-3.5 py-1.5">
          <span className="text-sm font-medium text-ink-900">{session.name}</span>
          <Badge variant="neutral">{m.roles[session.role]}</Badge>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t.accessibilityTitle}</CardTitle>
          <CardDescription>{t.accessibilityDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <AccessibilitySettings
            initialAllowed={initialPinchZoomAllowed}
            languageSwitcherLabel={m.language.label}
            labels={{
              pinchZoomLabel: t.pinchZoomLabel,
              pinchZoomDesc: t.pinchZoomDesc,
              pinchZoomStatusOn: t.pinchZoomStatusOn,
              pinchZoomStatusOff: t.pinchZoomStatusOff,
              pinchZoomNotice: t.pinchZoomNotice,
              pinchZoomSavedOn: t.pinchZoomSavedOn,
              pinchZoomSavedOff: t.pinchZoomSavedOff,
              languageLabel: t.languageLabel,
              languageDesc: t.languageDesc,
            }}
          />
        </CardContent>
      </Card>

      {isManagerOrOwner ? (
        <section aria-labelledby="operations-settings-heading" className="space-y-4">
          <div>
            <h2 id="operations-settings-heading" className="font-display text-2xl font-bold text-ink-900">
              {t.operationsTitle}
            </h2>
            <p className="mt-1 text-sm text-ink-700">{t.operationsDesc}</p>
          </div>

          {auditTemplateInfo ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-lg">{t.municipalityTitle}</CardTitle>
                  <Badge variant="default">{auditTemplateInfo.template.shortLabel}</Badge>
                </div>
                <CardDescription>{t.municipalityDesc}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <MunicipalitySettingsForm
                  action={saveAuditTemplateAction}
                  initialTemplateCode={auditTemplateInfo.templateCode}
                  labels={{
                    selectLabel: t.municipalitySelectLabel,
                    saveButton: t.municipalitySave,
                    savingButton: t.municipalitySaving,
                    guidelineYearLabel: t.municipalityYearBadge,
                    lawSourceLabel: t.municipalityLawSourceLabel,
                    dualSignatureBadge: t.municipalityDualSignatureBadge,
                    savedMessage: t.municipalitySaved,
                    savedMigratedSuffix: t.municipalitySavedMigrated,
                    errorInvalid: t.municipalityErrorInvalid,
                    errorForbidden: t.municipalityErrorForbidden,
                    errorGeneric: t.municipalityErrorGeneric,
                    auditLinkLabel: t.municipalityOpenAudit,
                  }}
                />
                <div className="flex justify-end">
                  <Button asChild variant="outline" size="sm">
                    <Link href="/audit">{t.municipalityOpenAudit}</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="flex flex-col justify-between transition-all duration-150 ease-out hover:-translate-y-0.5 hover:border-sage-300">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-lg">{t.servicesTitle}</CardTitle>
                  {serviceProfiles ? (
                    <Badge variant="neutral">
                      {formatMessage(t.servicesStatus, { count: serviceProfiles.length })}
                    </Badge>
                  ) : null}
                </div>
                <CardDescription>{t.servicesDesc}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline" size="sm">
                  <Link href="/services">{t.openLink}</Link>
                </Button>
              </CardContent>
            </Card>

            <Card className="flex flex-col justify-between transition-all duration-150 ease-out hover:-translate-y-0.5 hover:border-sage-300">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-lg">{t.payrollTitle}</CardTitle>
                  {payrollData ? (
                    <Badge variant="neutral">
                      {formatMessage(t.payrollStatus, {
                        version: payrollData.currentPolicy.version,
                        mode: t.payModes[payrollData.currentPolicy.payMode],
                      })}
                    </Badge>
                  ) : null}
                </div>
                <CardDescription>{t.payrollDesc}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline" size="sm">
                  <Link href="/payroll/settings">{t.openLink}</Link>
                </Button>
              </CardContent>
            </Card>

            {isOwner && subscriptionView ? (
              <>
                <Card className="flex flex-col justify-between transition-all duration-150 ease-out hover:-translate-y-0.5 hover:border-sage-300">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-lg">{t.billingTitle}</CardTitle>
                      <Badge variant="success">
                        {formatMessage(t.billingStatus, {
                          plan: subscriptionView.planCode.toUpperCase(),
                          status: subscriptionView.status,
                        })}
                      </Badge>
                    </div>
                    <CardDescription>{t.billingDesc}</CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-ink-500">
                      {formatMessage(t.billingDocsStatus, {
                        confirmed: confirmedDocsCount,
                        total: totalDocsCount,
                      })}
                    </span>
                    <Button asChild variant="outline" size="sm">
                      <Link href="/billing">{t.openLink}</Link>
                    </Button>
                  </CardContent>
                </Card>

                <Card className="flex flex-col justify-between transition-all duration-150 ease-out hover:-translate-y-0.5 hover:border-sage-300">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-lg">{t.onboardingTitle}</CardTitle>
                      <Badge variant="neutral">{t.onboardingStatus}</Badge>
                    </div>
                    <CardDescription>{t.onboardingDesc}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button asChild variant="outline" size="sm">
                      <Link href="/onboarding">{t.openLink}</Link>
                    </Button>
                  </CardContent>
                </Card>
              </>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
