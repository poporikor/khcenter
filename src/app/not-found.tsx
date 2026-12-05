import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <p className="text-sm font-semibold text-sage-700">404</p>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">찾을 수 없는 화면입니다.</h1>
        <p className="mt-2 text-sm text-ink-700">주소가 바뀌었거나 열람 권한이 없을 수 있습니다.</p>
        <Link
          href="/"
          className="mt-6 inline-flex h-12 items-center rounded-lg bg-primary px-5 font-semibold text-primary-foreground"
        >
          대시보드로
        </Link>
      </div>
    </main>
  );
}
