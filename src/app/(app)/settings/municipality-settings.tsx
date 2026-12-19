"use client";

import { useActionState, useState } from "react";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  AUDIT_TEMPLATE_LIST,
  getAuditTemplate,
  type AuditTemplateCode,
} from "@/lib/audit-templates";
import { formatMessage } from "@/lib/i18n";
import type { MunicipalitySettingsState } from "./actions";

export type MunicipalitySettingsLabels = {
  selectLabel: string;
  saveButton: string;
  savingButton: string;
  guidelineYearLabel: string;
  lawSourceLabel: string;
  dualSignatureBadge: string;
  savedMessage: string;
  savedMigratedSuffix: string;
  errorInvalid: string;
  errorForbidden: string;
  errorGeneric: string;
  auditLinkLabel: string;
};

export function MunicipalitySettingsForm({
  action,
  initialTemplateCode,
  labels,
}: {
  action: (
    prev: MunicipalitySettingsState,
    formData: FormData,
  ) => Promise<MunicipalitySettingsState>;
  initialTemplateCode: AuditTemplateCode;
  labels: MunicipalitySettingsLabels;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [selectedCode, setSelectedCode] = useState<AuditTemplateCode>(initialTemplateCode);
  const selectedTemplate = getAuditTemplate(selectedCode);

  const errorMessage =
    state.error === "invalid_template"
      ? labels.errorInvalid
      : state.error === "forbidden"
        ? labels.errorForbidden
        : state.error
          ? labels.errorGeneric
          : null;

  return (
    <form action={formAction} className="space-y-4">
      {state.ok && state.savedMunicipalityLabel ? (
        <StatusMessage tone="success">
          {formatMessage(labels.savedMessage, {
            municipality: state.savedMunicipalityLabel,
          })}
          {state.migratedCount && state.migratedCount > 0
            ? ` ${formatMessage(labels.savedMigratedSuffix, { count: state.migratedCount })}`
            : ""}
        </StatusMessage>
      ) : null}
      {errorMessage ? <StatusMessage tone="error">{errorMessage}</StatusMessage> : null}

      <div className="space-y-2">
        <Label htmlFor="checklist-template-select">{labels.selectLabel}</Label>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Select
            id="checklist-template-select"
            name="checklist_template_code"
            value={selectedCode}
            onChange={(event) => {
              const next = event.target.value as AuditTemplateCode;
              setSelectedCode(next);
            }}
            className="sm:max-w-md"
          >
            {AUDIT_TEMPLATE_LIST.map((tpl) => (
              <option key={tpl.code} value={tpl.code}>
                {tpl.municipalityLabel} ({tpl.guidelineYear})
              </option>
            ))}
          </Select>
          <Button type="submit" disabled={pending} className="sm:shrink-0">
            {pending ? labels.savingButton : labels.saveButton}
          </Button>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-ivory-200 bg-sage-25 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink-900">
            {selectedTemplate.guidelineTitle}
          </span>
          <Badge variant="neutral">
            {formatMessage(labels.guidelineYearLabel, {
              year: selectedTemplate.guidelineYear,
            })}
          </Badge>
          {selectedTemplate.requiresDualSignaturePerSession ? (
            <Badge variant="warning">{labels.dualSignatureBadge}</Badge>
          ) : null}
        </div>
        <p className="text-sm text-ink-700">{selectedTemplate.description}</p>
        <p className="text-xs text-ink-700">
          <span className="font-semibold text-ink-900">{labels.lawSourceLabel}:</span>{" "}
          {selectedTemplate.lawSource}
        </p>
        {selectedTemplate.dualSignatureNotice ? (
          <p className="rounded-lg border border-warning-ink/20 bg-warning-bg px-3 py-2 text-xs font-medium text-warning-ink">
            {selectedTemplate.dualSignatureNotice}
          </p>
        ) : null}
      </div>
    </form>
  );
}
