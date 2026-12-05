"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", label: "대시보드" },
  { href: "/clients", label: "아동" },
  { href: "/schedule", label: "일정" },
];

export function AppNav({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();

  return (
    <nav aria-label="주 메뉴" className={mobile ? "grid grid-cols-3" : "flex items-center gap-1"}>
      {ITEMS.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-lg text-sm font-medium transition-colors",
              mobile ? "flex min-h-14 flex-col items-center justify-center gap-0.5" : "px-3 py-2",
              active ? "bg-sage-100 text-sage-700" : "text-ink-700 hover:bg-sage-50 hover:text-sage-700",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
