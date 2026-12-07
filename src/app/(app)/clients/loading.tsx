import { getRequestMessages } from "@/lib/i18n/server";

export default async function ClientsLoading() {
  const { messages } = await getRequestMessages();
  return (
    <div className="space-y-8" aria-busy="true" aria-live="polite">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="h-9 w-28 animate-pulse rounded-lg bg-ivory-200" />
          <div className="h-5 w-80 max-w-full animate-pulse rounded bg-ivory-200" />
        </div>
        <div className="h-12 w-28 animate-pulse rounded-full bg-ivory-200" />
      </div>
      <div className="rounded-xl border border-ivory-300 bg-white p-5 sm:p-6">
        <div className="h-12 w-full animate-pulse rounded-lg bg-ivory-100" />
        <div className="mt-5 space-y-3">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="h-12 animate-pulse rounded-lg bg-ivory-100" />
          ))}
        </div>
      </div>
      <span className="sr-only">{messages.loading.clients}</span>
    </div>
  );
}
