"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/auth";
import type { Messages } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function AppNav({
  mobile = false,
  role,
  nav,
}: {
  mobile?: boolean;
  role?: Role;
  nav: Messages["nav"];
}) {
  const pathname = usePathname();
  const items = [
    { href: "/", label: nav.today },
    { href: "/clients", label: nav.clients },
    { href: "/schedule", label: nav.schedule },
  ];
  items.push({ href: "/reports", label: nav.reports });
  if (role === "owner" || role === "manager") {
    items.push(
      { href: "/payments", label: nav.payments },
      { href: "/services", label: nav.services },
      { href: "/payroll", label: nav.payroll },
      { href: "/audit", label: nav.audit },
    );
  } else if (role === "therapist") {
    items.push({ href: "/payroll", label: nav.payroll });
  }
  const columns = mobile
    ? items.length >= 7
      ? "grid-cols-7"
      : items.length === 6
        ? "grid-cols-6"
        : items.length === 5
          ? "grid-cols-5"
          : items.length === 4
            ? "grid-cols-4"
            : "grid-cols-3"
    : "";

  return (
    <nav aria-label={nav.ariaLabel} className={mobile ? `grid ${columns}` : "flex items-center gap-1"}>
      {items.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full text-sm font-medium transition-colors",
              mobile ? "flex min-h-14 flex-col items-center justify-center gap-0.5" : "px-4 py-2.5",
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
