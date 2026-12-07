import { getRequestMessages } from "@/lib/i18n/server";

export default async function ScheduleLoading() {
  const { messages } = await getRequestMessages();
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <div className="h-9 w-36 animate-pulse rounded-lg bg-ivory-200" />
        <div className="h-5 w-80 max-w-full animate-pulse rounded bg-ivory-200" />
      </div>
      <div className="h-28 animate-pulse rounded-xl border border-ivory-300 bg-white" />
      {[1, 2, 3].map((row) => (
        <div key={row} className="space-y-3 rounded-xl border border-ivory-300 bg-white p-5">
          <div className="h-6 w-48 animate-pulse rounded bg-ivory-200" />
          <div className="h-24 animate-pulse rounded-lg bg-ivory-100" />
        </div>
      ))}
      <span className="sr-only">{messages.loading.schedule}</span>
    </div>
  );
}
