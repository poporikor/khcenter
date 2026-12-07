import type { Metadata } from "next";
import { requireManager } from "@/lib/auth";
import { ServiceBadge } from "@/components/service-badge";
import { StatusMessage } from "@/components/status-message";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatWon } from "@/lib/billing-rules";
import { formatDateOnly } from "@/lib/format";
import { formatMessage, type Messages } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { listServiceProfiles } from "@/lib/service-profiles";
import { todayIso } from "@/lib/validation";
import { createServiceType, saveServiceProfile } from "./actions";
import { NewServiceForm } from "./new-service-form";
import { ServiceProfileForm } from "./service-profile-form";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.services.metaTitle };
}

function limitLabel(m: Messages, value: number | null) {
  return value === null ? m.common.limitNone : formatMessage(m.common.times, { count: value });
}

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireManager();
  const { locale, messages: m } = await getRequestMessages();
  const params = await searchParams;
  const profiles = await listServiceProfiles(session);
  const today = todayIso();
  const savedMessages: Record<string, string> = {
    created: m.services.savedCreated,
    profile: m.services.savedProfile,
  };
  const message = params.saved ? savedMessages[params.saved] : undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink-900">{m.services.title}</h1>
        <p className="mt-1 text-base text-ink-700">{m.services.intro}</p>
      </div>

      {message ? <StatusMessage tone="success">{message}</StatusMessage> : null}

      <Card>
        <CardHeader>
          <CardTitle>{m.services.addTitle}</CardTitle>
          <CardDescription>{m.services.addDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <NewServiceForm action={createServiceType} profiles={profiles} />
        </CardContent>
      </Card>

      <div className="space-y-5">
        {profiles.map((profile) => {
          const current = profile.current ?? profile.versions[0] ?? null;
          return (
            <Card key={profile.serviceType.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <ServiceBadge badgeKey={profile.serviceType.badgeKey}>
                    {profile.serviceType.name}
                  </ServiceBadge>
                  <span className="text-sm text-ink-700">
                    {m.serviceCategories[
                      profile.serviceType.category as keyof typeof m.serviceCategories
                    ] ?? profile.serviceType.category}
                  </span>
                  {current ? (
                    <span className="text-sm tabular-nums text-ink-700">
                      {formatMessage(m.services.currentVersion, {
                        version: current.version,
                        date: formatDateOnly(current.effectiveFrom, locale),
                      })}
                    </span>
                  ) : (
                    <span className="text-sm font-semibold text-warning-ink">
                      {m.services.notEffective}
                    </span>
                  )}
                </div>
                <CardTitle className="text-xl">{profile.serviceType.name}</CardTitle>
                <CardDescription>
                  {formatMessage(m.services.billing, {
                    cycle:
                      m.billingCycles[
                        (current?.billingCycle ?? profile.serviceType.billingCycle) as keyof typeof m.billingCycles
                      ],
                  })}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <dl className="grid gap-3 text-base sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt className="text-sm text-ink-700">{m.services.unitPrice}</dt>
                    <dd className="font-semibold tabular-nums text-ink-900">
                      {current ? formatWon(current.unitPrice, locale) : m.common.notSet}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-ink-700">{m.services.monthlyLimit}</dt>
                    <dd className="font-semibold tabular-nums text-ink-900">
                      {limitLabel(m, current?.monthlySessionLimit ?? null)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-ink-700">{m.services.termLimit}</dt>
                    <dd className="font-semibold tabular-nums text-ink-900">
                      {limitLabel(m, current?.termSessionLimit ?? null)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-ink-700">{m.services.formSet}</dt>
                    <dd className="font-semibold text-ink-900">{current?.formSet ?? m.common.notSet}</dd>
                  </div>
                </dl>

                <div>
                  <h3 className="text-base font-semibold text-ink-900">{m.services.gradeTable}</h3>
                  <div className="mt-2 overflow-x-auto rounded-lg border border-ivory-200">
                    <table className="w-full min-w-[34rem] text-left text-sm">
                      <thead className="bg-sage-50 text-ink-700">
                        <tr>
                          <th className="px-3 py-2 font-semibold">{m.services.grade}</th>
                          <th className="px-3 py-2 font-semibold">{m.services.incomeBasis}</th>
                          <th className="px-3 py-2 text-right font-semibold">{m.services.governmentSupport}</th>
                          <th className="px-3 py-2 text-right font-semibold">{m.services.selfPay}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ivory-200">
                        {(current?.grades ?? []).map((grade) => (
                          <tr key={grade.code}>
                            <td className="px-3 py-2 font-medium text-ink-900">{grade.label}</td>
                            <td className="px-3 py-2 text-ink-700">{grade.incomeBasis}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-ink-900">
                              {formatWon(grade.governmentSupport, locale)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-ink-900">
                              {formatWon(grade.selfPay, locale)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <h3 className="text-base font-semibold text-ink-900">{m.services.recordItems}</h3>
                    <p className="mt-1 text-base text-ink-700">
                      {(current?.recordItems ?? []).join(" · ") || m.common.notSet}
                    </p>
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-ink-900">{m.services.overlapRules}</h3>
                    {profile.overlaps.length === 0 ? (
                      <p className="mt-1 text-base text-ink-700">{m.services.noOverlap}</p>
                    ) : (
                      <ul className="mt-1 space-y-1 text-base text-ink-700">
                        {profile.overlaps.map((rule, index) => (
                          <li key={index}>
                            {rule.otherName}
                            {rule.sameAreaOnly ? ` · ${m.services.sameArea}` : ""}
                            {rule.serviceAreaLabel ? ` · ${rule.serviceAreaLabel}` : ""}
                            {rule.conflictsAreaLabel ? ` ↔ ${rule.conflictsAreaLabel}` : ""}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <details className="rounded-xl border border-ivory-300 p-4">
                  <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold text-sage-700">
                    {m.services.versionSave}
                  </summary>
                  <p className="mt-1 text-sm text-ink-700">{m.services.versionHelp}</p>
                  <div className="mt-4">
                    <ServiceProfileForm
                      action={saveServiceProfile.bind(null, profile.serviceType.id)}
                      serviceTypeId={profile.serviceType.id}
                      version={current}
                      today={today}
                    />
                  </div>
                </details>

                <details className="rounded-xl border border-ivory-300 p-4">
                  <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold text-ink-900">
                    {formatMessage(m.services.versionHistory, { count: profile.versions.length })}
                  </summary>
                  <ul className="mt-3 divide-y divide-ivory-200">
                    {profile.versions.map((version) => (
                      <li key={version.id} className="py-2 text-base">
                        <span className="font-semibold tabular-nums text-ink-900">
                          v{version.version}
                        </span>
                        <span className="text-ink-700">
                          {" "}
                          {formatMessage(m.services.versionLine, {
                            date: formatDateOnly(version.effectiveFrom, locale),
                            price: formatWon(version.unitPrice, locale),
                            limit: limitLabel(m, version.monthlySessionLimit),
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
