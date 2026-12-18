import Link from "next/link";
import { getRequestMessages } from "@/lib/i18n/server";

export default async function NotFound() {
  const { messages: m } = await getRequestMessages();
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <p className="text-sm font-semibold text-sage-700">404</p>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">{m.notFound.title}</h1>
        <p className="mt-2 text-sm text-ink-700">{m.notFound.desc}</p>
        <Link
          href="/"
          className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold leading-none text-primary-foreground"
        >
          {m.notFound.dashboard}
        </Link>
      </div>
    </main>
  );
}
