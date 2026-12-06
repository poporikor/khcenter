"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { ConsentSigner } from "@/lib/consent";
import type { FormState } from "@/lib/validation";

export function ConsentForm({
  action,
  intent,
  target,
  staffName,
  signers,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  intent: "sign" | "revoke";
  /** 화면에서 확인한 문서(서명) 또는 기록(철회) */
  target: { name: "document_id" | "record_id"; value: string };
  /** 대면 진행 직원 이름. 보호자 본인 로그인이면 null */
  staffName: string | null;
  signers: ConsentSigner[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const id = useId();
  // Controlled, so a rejected submit keeps what was typed.
  const [guardianId, setGuardianId] = useState("");
  const [name, setName] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const revoke = intent === "revoke";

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
          <Label htmlFor={`${id}-guardian`}>{revoke ? "철회하는 보호자" : "서명할 보호자"}</Label>
          <Select
            id={`${id}-guardian`}
            name="guardian_id"
            required
            value={guardianId}
            onChange={(event) => setGuardianId(event.target.value)}
          >
            <option value="" disabled>
              보호자를 선택하세요
            </option>
            {signers.map((signer) => (
              <option key={signer.id} value={signer.id}>
                {signer.name}
                {signer.isLegalRep ? " (법정대리인)" : ""}
              </option>
            ))}
          </Select>
          <p className="text-base text-ink-700">
            센터 대면 {revoke ? "철회" : "서명"}입니다. 보호자가 이 화면에서 직접 입력해 주세요. 진행 직원 {staffName}의 이름과
            시각이 함께 기록됩니다.
          </p>
        </div>
      ) : (
        <p className="rounded-xl border border-ivory-300 bg-ivory-100 px-4 py-3 text-base text-ink-900">
          서명자: <strong className="font-semibold">{signers[0]?.name}</strong>
          {signers[0]?.isLegalRep ? " · 법정대리인" : ""}
        </p>
      )}

      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>서명자 성명</Label>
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
          보호자 본인이 직접 입력합니다. 연결된 보호자 이름과 같아야 합니다.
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
        <span>
          {revoke
            ? "서명자 본인이 이 동의를 철회합니다. 이전 서명 기록은 지워지지 않습니다."
            : "위 동의 문구를 읽었고, 서명자 본인이 이 내용에 동의합니다."}
        </span>
      </label>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" variant={revoke ? "outline" : "default"} disabled={pending} className="w-full sm:w-auto">
          {pending ? "저장 중…" : revoke ? "철회 기록 남기기" : "서명하고 저장"}
        </Button>
        <p className="text-base text-ink-700">시각은 저장하는 순간 서버 시각으로 기록됩니다.</p>
      </div>
    </form>
  );
}
