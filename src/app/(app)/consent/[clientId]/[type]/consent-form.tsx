"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { ConsentSigner } from "@/lib/consent";
import { formatMessage, type Messages } from "@/lib/i18n";
import type { FormState } from "@/lib/validation";

export function ConsentForm({
  action,
  intent,
  target,
  staffName,
  signers,
  messages,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  intent: "sign" | "revoke";
  /** 화면에서 확인한 문서(서명) 또는 기록(철회) */
  target: { name: "document_id" | "record_id"; value: string };
  /** 대면 진행 직원 이름. 보호자 본인 로그인이면 null */
  staffName: string | null;
  signers: ConsentSigner[];
  messages: Messages;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const id = useId();
  // Controlled, so a rejected submit keeps what was typed.
  const [guardianId, setGuardianId] = useState("");
  const [name, setName] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const revoke = intent === "revoke";
  const m = messages.consentForm;

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name={target.name} value={target.value} />
      {state.errors?.form ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-danger-bg px-4 py-3 text-base text-danger-ink"
        >
          {state.errors.form}
        </p>
      ) : null}

      {staffName ? (
        <div className="space-y-2">
          <Label htmlFor={`${id}-guardian`}>{revoke ? m.guardianRevoke : m.guardianSign}</Label>
          <Select
            id={`${id}-guardian`}
            name="guardian_id"
            required
            value={guardianId}
            onChange={(event) => setGuardianId(event.target.value)}
          >
            <option value="" disabled>
              {m.guardianPlaceholder}
            </option>
            {signers.map((signer) => (
              <option key={signer.id} value={signer.id}>
                {signer.name}
                {signer.isLegalRep ? m.legalRepSuffix : ""}
              </option>
            ))}
          </Select>
          <p className="text-base text-ink-700">
            {formatMessage(revoke ? m.inPersonRevoke : m.inPersonSign, { name: staffName })}
          </p>
        </div>
      ) : (
        <p className="rounded-xl border border-ivory-300 bg-ivory-100 px-4 py-3 text-base text-ink-900">
          {m.signerLabel}
          <strong className="font-semibold">{signers[0]?.name}</strong>
          {signers[0]?.isLegalRep ? m.legalRepTag : ""}
        </p>
      )}

      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>{m.nameLabel}</Label>
        <Input
          id={`${id}-name`}
          name="signed_name"
          required
          autoComplete={staffName ? "off" : "name"}
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-describedby={`${id}-hint`}
        />
        <p id={`${id}-hint`} className="text-base text-ink-700">
          {m.nameHint}
        </p>
      </div>

      <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-ivory-300 bg-white px-4 py-3 text-base text-ink-900">
        <input
          type="checkbox"
          name="confirm"
          required
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          className="mt-1 size-5 shrink-0 accent-sage-600"
        />
        <span>{revoke ? m.revokeConfirm : m.signConfirm}</span>
      </label>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" variant={revoke ? "outline" : "default"} disabled={pending} className="w-full sm:w-auto">
          {pending ? m.saving : revoke ? m.revokeSubmit : m.signSubmit}
        </Button>
        <p className="text-base text-ink-700">{m.serverTime}</p>
      </div>
    </form>
  );
}
