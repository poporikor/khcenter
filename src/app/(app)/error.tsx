"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="space-y-4 rounded-xl border border-ivory-300 bg-white p-6 sm:p-8" role="alert">
      <p className="text-sm font-semibold text-danger-ink">문제가 발생했습니다</p>
      <h1 className="font-display text-2xl font-bold text-ink-900">
        화면을 불러오지 못했습니다
      </h1>
      <p className="text-base text-ink-700">
        잠시 후 다시 시도해 주세요. 같은 문제가 반복되면 센터 관리자에게 알려 주세요.
      </p>
      {error.digest ? <p className="text-sm text-ink-500">오류 코드: {error.digest}</p> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={reset}>
          다시 시도
        </Button>
        <Button asChild variant="outline">
          <Link href="/">오늘 할 일로</Link>
        </Button>
      </div>
    </div>
  );
}
