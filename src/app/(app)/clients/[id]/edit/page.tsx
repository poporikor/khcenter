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

export const metadata = { title: "아동 수정" };

const SAVED_MESSAGE: Record<string, string> = {
  "1": "저장했습니다.",
  service: "사업을 등록했습니다.",
  "service-pending": "중복 예외 승인 요청을 등록했습니다. 원장 승인 후 이용할 수 있습니다.",
  "service-approved": "중복 예외를 승인했습니다.",
  "service-rejected": "중복 예외를 거절했습니다.",
};

export default async function EditClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireManager();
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
  const savedMessage = saved ? SAVED_MESSAGE[saved] : undefined;

  return (
    <div className="space-y-8">
      <div>
        <Link
          href={`/clients/${client.id}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {client.name} 상세
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">{client.name} 수정</h1>
        <p className="mt-1 text-base text-ink-700">
          기본 정보와 사업·보호자 연결을 이 화면에서 관리합니다.
        </p>
      </div>

      {savedMessage ? <StatusMessage tone="success">{savedMessage}</StatusMessage> : null}

      <Card>
        <CardHeader>
          <CardTitle>기본 정보</CardTitle>
          <CardDescription>저장한 내용은 아동 목록과 상세에 바로 반영됩니다.</CardDescription>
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

      <SectionDisclosure title="보호자 연결" meta={`${client.guardians.length}명`}>
        <div className="space-y-5">
          <p className="text-sm text-ink-700">
            한 아이에 여러 보호자, 한 보호자에 여러 아이를 연결할 수 있습니다. 법정대리인과
            수신·결제 역할을 보호자별로 지정합니다.
          </p>
          <div id="linked-guardians">
            {client.guardians.length === 0 ? (
              <p className="rounded-xl border border-dashed border-ivory-300 bg-ivory-100/60 px-4 py-6 text-center text-base text-ink-700">
                연결된 보호자가 없습니다.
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
            <p className="text-base text-ink-700">등록된 보호자가 없습니다. 먼저 보호자를 등록해 주세요.</p>
          ) : (
            <GuardianLinkForm
              action={linkGuardian.bind(null, client.id)}
              guardians={guardians}
            />
          )}

          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href={`/guardians/new?clientId=${client.id}`}>새 보호자 등록</Link>
          </Button>
        </div>
      </SectionDisclosure>
    </div>
  );
}
