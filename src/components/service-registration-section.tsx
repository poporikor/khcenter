import {
  addServiceRegistration,
  approveServiceRegistration,
  rejectServiceRegistration,
} from "@/app/(app)/clients/service-actions";
import { ServiceRegistrationForm } from "@/app/(app)/clients/service-registration-form";
import { SectionDisclosure } from "@/components/section-disclosure";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BILLING_CYCLE_LABEL,
  EXCEPTION_STATUS_LABEL,
  SERVICE_STATUS_LABEL,
  type ServiceArea,
  type ServiceRegistration,
  type ServiceType,
} from "@/lib/services";
import { todayIso } from "@/lib/validation";

const STATUS_VARIANT = {
  active: "success",
  pending: "warning",
  rejected: "danger",
  ended: "neutral",
} as const;

export function ClientServiceSection({
  clientId,
  role,
  serviceTypes,
  areas,
  registrations,
}: {
  clientId: string;
  role: string;
  serviceTypes: ServiceType[];
  areas: ServiceArea[];
  registrations: ServiceRegistration[];
}) {
  const canApprove = role === "owner";
  const registeredServiceTypeIds = registrations
    .filter((registration) => registration.status === "active" || registration.status === "pending")
    .map((registration) => registration.serviceTypeId);

  return (
    <SectionDisclosure
      title="사업 등록"
      meta={registrations.length > 0 ? `${registrations.length}건` : undefined}
    >
      <div className="space-y-6">
        <p className="text-sm text-ink-700">
          한 아동에 여러 사업을 등록할 수 있습니다. 정해진 중복 조합은 예외 사유·증빙을
          입력하고 원장 승인을 받아야 합니다.
        </p>
        {registrations.length === 0 ? (
          <p className="rounded-lg border border-ivory-300 bg-ivory-100 px-4 py-4 text-base text-ink-700">
            등록된 사업이 없습니다.
          </p>
        ) : (
          <ul className="divide-y divide-ivory-200">
            {registrations.map((registration) => (
              <li key={registration.id} className="space-y-3 py-4 first:pt-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-semibold text-ink-900">
                      {registration.serviceName}
                      {registration.areaLabel ? (
                        <span className="font-normal text-ink-700">
                          {" "}
                          · {registration.areaLabel}
                          {registration.area === "other" && registration.areaMemo
                            ? ` (${registration.areaMemo})`
                            : ""}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-base text-ink-700">
                      회당 정산 · {BILLING_CYCLE_LABEL[registration.billingCycle]} · 시작{" "}
                      {registration.startedOn}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={STATUS_VARIANT[registration.status]}>
                      {SERVICE_STATUS_LABEL[registration.status]}
                    </Badge>
                    {registration.exceptionStatus !== "none" ? (
                      <Badge
                        variant={
                          registration.exceptionStatus === "approved"
                            ? "success"
                            : registration.exceptionStatus === "rejected"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {EXCEPTION_STATUS_LABEL[registration.exceptionStatus]}
                      </Badge>
                    ) : null}
                  </div>
                </div>

                {registration.exceptionStatus !== "none" ? (
                  <div className="rounded-lg bg-ivory-100 px-4 py-3 text-base text-ink-700">
                    <p>
                      <span className="font-semibold text-ink-900">사유</span>{" "}
                      {registration.exceptionReason}
                    </p>
                    <p className="mt-1">
                      <span className="font-semibold text-ink-900">증빙</span>{" "}
                      {registration.exceptionEvidence}
                    </p>
                    {registration.requestedByName ? (
                      <p className="mt-1">요청 {registration.requestedByName}</p>
                    ) : null}
                    {registration.decidedByName ? (
                      <p className="mt-1">결정 {registration.decidedByName}</p>
                    ) : null}
                  </div>
                ) : null}

                {registration.status === "pending" ? (
                  canApprove ? (
                    <div className="flex flex-wrap gap-2">
                      <form action={approveServiceRegistration.bind(null, registration.id)}>
                        <Button type="submit" size="sm">
                          예외 승인
                        </Button>
                      </form>
                      <form action={rejectServiceRegistration.bind(null, registration.id)}>
                        <Button type="submit" size="sm" variant="outline">
                          거절
                        </Button>
                      </form>
                    </div>
                  ) : (
                    <p className="text-base font-medium text-warning-ink">
                      원장 승인을 기다리고 있습니다.
                    </p>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        )}

        <div className="rounded-xl border border-ivory-300 p-4 sm:p-5">
          <h3 className="text-lg font-semibold text-ink-900">사업 추가</h3>
          <div className="mt-4">
            <ServiceRegistrationForm
              action={addServiceRegistration.bind(null, clientId)}
              serviceTypes={serviceTypes}
              areas={areas}
              registeredServiceTypeIds={registeredServiceTypeIds}
              today={todayIso()}
            />
          </div>
        </div>
      </div>
    </SectionDisclosure>
  );
}
