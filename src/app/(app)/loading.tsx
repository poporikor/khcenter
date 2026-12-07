import { getRequestMessages } from "@/lib/i18n/server";

export default async function AppLoading() {
  const { messages } = await getRequestMessages();
  return (
    <div className="space-y-8" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <div className="h-9 w-40 animate-pulse rounded-lg bg-ivory-200" />
        <div className="h-5 w-72 max-w-full animate-pulse rounded bg-ivory-200" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="h-28 animate-pulse rounded-xl border border-ivory-300 bg-white"
          />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-xl border border-ivory-300 bg-white" />
      <span className="sr-only">{messages.loading.app}</span>
    </div>
  );
}
