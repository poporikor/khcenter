import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SectionDisclosure } from "@/components/section-disclosure";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { getClientDetail, listGuardians, listStaff } from "@/lib/data";
import { listClientServiceRegistrations, listServiceAreas, listServiceTypes } from "@/lib/services";
import { linkGuardian, updateClient, updateGuardianLink } from "../../actions";
import { ClientForm } from "../../client-form";
import { GuardianLinkEditor, GuardianLinkForm } from "../../guardian-link-forms";
import { ClientServiceSection } from "@/components/service-registration-section";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.clientForm.editMeta };
}

export default async function EditClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireManager();
  const { messages: m } = await getRequestMessages();
  const { id } = await params;
  const { saved } = await searchParams;
  const client = await getClientDetail(session, id);
  if (!client) notFound();

  const [staff, guardians, serviceTypes, serviceAreas, serviceRegistrations] = await Promise.all([
    listStaff(session),
    listGuardians(session),
    listServiceTypes(session),
    listServiceAreas(session),
    listClientServiceRegistrations(session, client.id),
  ]);
  const savedMessages: Record<string, string | undefined> = {
    "1": m.clientForm.saved,
    service: m.clientForm.savedService,
    "service-pending": m.clientForm.savedServicePending,
    "service-approved": m.clientForm.savedServiceApproved,
    "service-rejected": m.clientForm.savedServiceRejected,
  };
  const savedMessage = saved ? savedMessages[saved] : undefined;

  return (
    <div className="space-y-8">
      <div>
        <Link
          href={`/clients/${client.id}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {formatMessage(m.clientForm.editBack, { name: client.name })}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">
          {formatMessage(m.clientForm.editTitle, { name: client.name })}
        </h1>
        <p className="mt-1 text-base text-ink-700">{m.clientForm.editIntro}</p>
      </div>

      {savedMessage ? <StatusMessage tone="success">{savedMessage}</StatusMessage> : null}

      <Card>
        <CardHeader>
          <CardTitle>{m.clientForm.basicInfo}</CardTitle>
          <CardDescription>{m.clientForm.editBasicDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <ClientForm
            action={updateClient.bind(null, client.id)}
            staff={staff}
            initial={{
              name: client.name,
              birthDate: client.birthDate,
              gender: client.gender,
              ageGroup: client.ageGroup,
              status: client.status,
              primaryStaffId: client.primaryStaffId,
              referralSource: client.referralSource,
              memo: client.memo,
            }}
          />
        </CardContent>
      </Card>

      <ClientServiceSection
        clientId={client.id}
        role={session.role}
        serviceTypes={serviceTypes}
        areas={serviceAreas}
        registrations={serviceRegistrations}
      />

      <SectionDisclosure
        title={m.clientForm.guardianSectionTitle}
        meta={formatMessage(m.clientForm.guardianSectionMeta, { count: client.guardians.length })}
      >
        <div className="space-y-5">
          <p className="text-sm text-ink-700">{m.clientForm.guardianSectionDesc}</p>
          <div id="linked-guardians">
            {client.guardians.length === 0 ? (
              <p className="rounded-xl border border-dashed border-ivory-300 bg-ivory-100/60 px-4 py-6 text-center text-base text-ink-700">
                {m.clientForm.noGuardians}
              </p>
            ) : (
              <div className="divide-y divide-ivory-200">
                {client.guardians.map((guardian) => (
                  <GuardianLinkEditor
                    key={guardian.id}
                    action={updateGuardianLink.bind(null, client.id, guardian.id)}
                    link={{
                      guardianName: guardian.name,
                      role: guardian.role,
                      isLegalRep: guardian.isLegalRep,
                      isPayer: guardian.isPayer,
                      isNotifier: guardian.isNotifier,
                      isSigner: guardian.isSigner,
                      canViewReport: guardian.canViewReport,
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          {guardians.length === 0 ? (
            <p className="text-base text-ink-700">{m.clientForm.noGuardiansRegistered}</p>
          ) : (
            <GuardianLinkForm
              action={linkGuardian.bind(null, client.id)}
              guardians={guardians}
            />
          )}

          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href={`/guardians/new?clientId=${client.id}`}>{m.clientForm.newGuardian}</Link>
          </Button>
        </div>
      </SectionDisclosure>
    </div>
  );
}
