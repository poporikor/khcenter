"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotesError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="space-y-4 rounded-xl border border-ivory-300 bg-white p-6" role="alert">
      <h1 className="font-display text-2xl font-bold text-ink-900">
        회기 일지를 불러오지 못했습니다
      </h1>
      <p className="text-base text-ink-700">
        네트워크 상태를 확인한 뒤 다시 시도해 주세요. 저장하지 않은 내용은 남지 않습니다.
      </p>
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
