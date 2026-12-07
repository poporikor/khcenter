import { getRequestMessages } from "@/lib/i18n/server";

export default async function NotesLoading() {
  const { messages } = await getRequestMessages();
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
      <span className="sr-only">{messages.loading.notes}</span>
    </div>
  );
}
