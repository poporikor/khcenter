export default function NotesLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <div className="h-5 w-28 animate-pulse rounded bg-ivory-200" />
        <div className="h-9 w-64 max-w-full animate-pulse rounded-lg bg-ivory-200" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="h-96 animate-pulse rounded-xl border border-ivory-300 bg-white" />
        <div className="h-96 animate-pulse rounded-xl border border-ivory-300 bg-white" />
      </div>
      <span className="sr-only">회기 일지를 불러오는 중입니다.</span>
    </div>
  );
}
