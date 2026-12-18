"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Role } from "@/lib/auth";
import type { Messages } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: IconName };
type IconName =
  | "home"
  | "clients"
  | "schedule"
  | "reports"
  | "payments"
  | "services"
  | "payroll"
  | "audit"
  | "billing"
  | "more"
  | "close";

function NavIcon({ name, className }: { name: IconName; className?: string }) {
  const common = {
    className: cn("h-5 w-5 shrink-0", className),
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "home":
      return (
        <svg {...common}>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V21h14V9.5" />
          <path d="M9.5 21v-6h5v6" />
        </svg>
      );
    case "clients":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.25" />
          <path d="M3.5 20c.5-3.5 2.75-5.25 5.5-5.25S14 16.5 14.5 20" />
          <path d="M15.5 5.5a3 3 0 0 1 0 5.5" />
          <path d="M17.5 14.9c1.7.7 2.7 2.3 3 5.1" />
        </svg>
      );
    case "schedule":
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="16" rx="2.5" />
          <path d="M3.5 10h17" />
          <path d="M8 3v4M16 3v4" />
        </svg>
      );
    case "reports":
      return (
        <svg {...common}>
          <path d="M4 20h16" />
          <path d="M6.5 16v-5M11 16V8M15.5 16v-3M19.5 16V5.5" />
        </svg>
      );
    case "payments":
      return (
        <svg {...common}>
          <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
          <path d="M2.5 10.5h19" />
        </svg>
      );
    case "services":
      return (
        <svg {...common}>
          <rect x="3.5" y="7.5" width="17" height="13" rx="2.5" />
          <path d="M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5" />
          <path d="M3.5 12.5h17" />
        </svg>
      );
    case "payroll":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M8.5 8.5 12 12.5l3.5-4M12 12.5V17M9.5 13.5h5M9.5 15.5h5" />
        </svg>
      );
    case "audit":
      return (
        <svg {...common}>
          <path d="M12 3 5 5.5v5c0 4.5 3 8 7 10.5 4-2.5 7-6 7-10.5v-5L12 3Z" />
          <path d="m9 11.5 2 2 4-4" />
        </svg>
      );
    case "billing":
      return (
        <svg {...common}>
          <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
          <path d="M7 9.5h4M7 12.5h2.5" />
          <circle cx="16" cy="12" r="2" />
        </svg>
      );
    case "more":
      return (
        <svg {...common}>
          <circle cx="5" cy="12" r="1" />
          <circle cx="12" cy="12" r="1" />
          <circle cx="19" cy="12" r="1" />
        </svg>
      );
    case "close":
      return (
        <svg {...common}>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      );
  }
}

function useNavGroups(nav: Messages["nav"], role?: Role) {
  const care: NavItem[] = [
    { href: "/clients", label: nav.clients, icon: "clients" },
    { href: "/schedule", label: nav.schedule, icon: "schedule" },
    { href: "/reports", label: nav.reports, icon: "reports" },
    { href: "/guardian", label: nav.guardian, icon: "clients" },
  ];
  const manage: NavItem[] = [
    { href: "/payments", label: nav.payments, icon: "payments" },
    { href: "/services", label: nav.services, icon: "services" },
    { href: "/payroll", label: nav.payroll, icon: "payroll" },
    { href: "/audit", label: nav.audit, icon: "audit" },
    ...(role === "owner"
      ? [
          { href: "/billing", label: nav.billing, icon: "billing" as const },
          { href: "/onboarding", label: nav.onboarding, icon: "services" as const },
        ]
      : []),
  ];
  const home: NavItem = { href: "/", label: nav.today, icon: "home" };
  const all = [home, ...care, ...(role === "owner" || role === "manager" ? manage : role === "therapist" ? [manage[2]] : [])];
  return { home, care, manage: role === "owner" || role === "manager" ? manage : role === "therapist" ? [manage[2]] : [], all };
}

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

const itemBase =
  "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 focus-visible:ring-offset-2 focus-visible:ring-offset-ivory";

function NavLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={cn(
        itemBase,
        active
          ? "bg-sage-100 text-sage-700"
          : "text-ink-700 hover:bg-sage-50 hover:text-sage-700",
      )}
    >
      <NavIcon name={item.icon} className={active ? "text-sage-600" : "text-ink-500"} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-ink-500">
      {children}
    </p>
  );
}

export function AppSidebar({ role, nav }: { role?: Role; nav: Messages["nav"] }) {
  const pathname = usePathname();
  const { home, care, manage } = useNavGroups(nav, role);
  return (
    <nav aria-label={nav.ariaLabel} className="flex h-full flex-col overflow-y-auto px-3 pb-6">
      <Link
        href={home.href}
        aria-current={isActive(pathname, home.href) ? "page" : undefined}
        className={cn(
          itemBase,
          "mt-2",
          isActive(pathname, home.href)
            ? "bg-sage-100 text-sage-700"
            : "text-ink-700 hover:bg-sage-50 hover:text-sage-700",
        )}
      >
        <NavIcon name="home" className={isActive(pathname, home.href) ? "text-sage-600" : "text-ink-500"} />
        <span className="truncate">{home.label}</span>
      </Link>
      <SectionLabel>{nav.groups.care}</SectionLabel>
      <div className="flex flex-col gap-0.5">
        {care.map((item) => (
          <NavLink key={item.href} item={item} active={isActive(pathname, item.href)} />
        ))}
      </div>
      {manage.length > 0 && (
        <>
          <SectionLabel>{nav.groups.manage}</SectionLabel>
          <div className="flex flex-col gap-0.5">
            {manage.map((item) => (
              <NavLink key={item.href} item={item} active={isActive(pathname, item.href)} />
            ))}
          </div>
        </>
      )}
    </nav>
  );
}

export function MobileNav({ role, nav }: { role?: Role; nav: Messages["nav"] }) {
  const pathname = usePathname();
  const { all } = useNavGroups(nav, role);
  const [open, setOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const extras = all.length > 5 ? all.slice(4) : [];
  const primary = extras.length > 0 ? all.slice(0, 4) : all;

  useEffect(() => {
    if (!open) return;
    const sheet = sheetRef.current;
    const focusables = sheet?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled])',
    );
    focusables?.[0]?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        moreButtonRef.current?.focus();
        return;
      }
      if (e.key === "Tab" && focusables && focusables.length > 0) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const closeSheet = useCallback(() => {
    setOpen(false);
    moreButtonRef.current?.focus();
  }, []);

  const moreGroups = [
    { label: nav.groups.care, items: extras.filter((i) => careHref(i.href)) },
    { label: nav.groups.manage, items: extras.filter((i) => !careHref(i.href)) },
  ].filter((g) => g.items.length > 0);

  return (
    <>
      <nav
        aria-label={nav.ariaLabel}
        className="grid grid-flow-col auto-cols-fr"
      >
        {primary.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500",
                active ? "text-sage-700" : "text-ink-500 hover:text-sage-700",
              )}
            >
              <NavIcon name={item.icon} className={active ? "text-sage-600" : "text-ink-500"} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        {extras.length > 0 && (
          <button
            ref={moreButtonRef}
            type="button"
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label={nav.openMenu}
            onClick={() => setOpen(true)}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500",
              extras.some((i) => isActive(pathname, i.href))
                ? "text-sage-700"
                : "text-ink-500 hover:text-sage-700",
            )}
          >
            <NavIcon name="more" className={extras.some((i) => isActive(pathname, i.href)) ? "text-sage-600" : "text-ink-500"} />
            <span className="truncate">{nav.more}</span>
          </button>
        )}
      </nav>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-ink-900/40"
            onClick={closeSheet}
            aria-hidden="true"
          />
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label={nav.openMenu}
            className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-ivory-300 bg-white pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-8px_32px_rgb(43_47_51_/_0.16)]"
          >
            <div className="flex items-center justify-between px-4 pt-4">
              <p className="text-sm font-semibold text-ink-900">{nav.ariaLabel}</p>
              <button
                type="button"
                onClick={closeSheet}
                aria-label={nav.close}
                className="flex h-9 w-9 items-center justify-center rounded-full text-ink-500 transition-colors duration-150 hover:bg-sage-50 hover:text-sage-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
              >
                <NavIcon name="close" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto px-3 pt-1">
              {moreGroups.map((group) => (
                <div key={group.label}>
                  <SectionLabel>{group.label}</SectionLabel>
                  <div className="flex flex-col gap-0.5">
                    {group.items.map((item) => (
                      <NavLink
                        key={item.href}
                        item={item}
                        active={isActive(pathname, item.href)}
                        onNavigate={closeSheet}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function careHref(href: string) {
  return href === "/clients" || href === "/schedule" || href === "/reports" || href === "/guardian";
}
