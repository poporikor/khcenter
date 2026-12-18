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
  | "notes"
  | "reports"
  | "payments"
  | "services"
  | "payroll"
  | "audit"
  | "billing"
  | "settings"
  | "more"
  | "close"
  | "chevron";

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
    case "notes":
      return (
        <svg {...common}>
          <rect x="4.5" y="3.5" width="15" height="17" rx="2.5" />
          <path d="M8.5 8.5h7M8.5 12.5h7M8.5 16.5h4.5" />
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
    case "settings":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.78 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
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
    case "chevron":
      return (
        <svg {...common}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      );
  }
}

type NavGroup = {
  key: "daily" | "communicate" | "operations" | "settings";
  label: string;
  items: NavItem[];
};

function useNavGroups(nav: Messages["nav"], role?: Role) {
  const daily: NavItem[] =
    role === "guardian"
      ? [
          { href: "/", label: nav.today, icon: "home" },
          { href: "/clients", label: nav.clients, icon: "clients" },
        ]
      : [
          { href: "/", label: nav.today, icon: "home" },
          { href: "/schedule", label: nav.schedule, icon: "schedule" },
          { href: "/notes", label: nav.notes, icon: "notes" },
          { href: "/clients", label: nav.clients, icon: "clients" },
        ];
  const communicate: NavItem[] = [
    { href: "/reports", label: nav.reports, icon: "reports" },
    { href: "/guardian", label: nav.guardian, icon: "clients" },
  ];
  const operations: NavItem[] =
    role === "owner" || role === "manager"
      ? [
          { href: "/payments", label: nav.payments, icon: "payments" },
          { href: "/payroll", label: nav.payroll, icon: "payroll" },
          { href: "/audit", label: nav.audit, icon: "audit" },
        ]
      : role === "therapist"
        ? [{ href: "/payroll", label: nav.payroll, icon: "payroll" }]
        : [];
  const settings: NavItem[] = [
    { href: "/settings", label: nav.settings, icon: "settings" },
  ];

  const allGroups: NavGroup[] = [
    { key: "daily", label: nav.groups.daily, items: daily },
    { key: "communicate", label: nav.groups.communicate, items: communicate },
    { key: "operations", label: nav.groups.operations, items: operations },
    { key: "settings", label: nav.groups.settings, items: settings },
  ];
  const groups = allGroups.filter((g) => g.items.length > 0);

  const all = groups.flatMap((g) => g.items);
  return { groups, settings, all };
}

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

const itemBase =
  "group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 focus-visible:ring-offset-2 focus-visible:ring-offset-ivory";

function NavLink({
  item,
  active,
  onNavigate,
  className,
}: {
  item: NavItem;
  active: boolean;
  onNavigate?: () => void;
  className?: string;
}) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={cn(
        itemBase,
        active
          ? "bg-sage-100 text-sage-700 shadow-soft"
          : "text-ink-700 hover:translate-x-0.5 hover:bg-sage-50 hover:text-sage-700",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-1 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-sage-600 transition-all duration-200 ease-out",
          active ? "scale-y-100 opacity-100" : "scale-y-0 opacity-0 group-hover:scale-y-50 group-hover:opacity-40",
        )}
      />
      <NavIcon
        name={item.icon}
        className={cn(
          "transition-colors duration-200",
          active ? "text-sage-600" : "text-ink-500 group-hover:text-sage-600",
        )}
      />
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

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="animate-content-enter">
      {children}
    </div>
  );
}

export function AppSidebar({ role, nav }: { role?: Role; nav: Messages["nav"] }) {
  const pathname = usePathname();
  const { groups, settings } = useNavGroups(nav, role);
  const onSettingsRoute =
    settings.some((item) => isActive(pathname, item.href)) ||
    pathname.startsWith("/services") ||
    pathname.startsWith("/billing") ||
    pathname.startsWith("/onboarding") ||
    pathname.startsWith("/payroll/settings");
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [prevOnSettings, setPrevOnSettings] = useState(onSettingsRoute);

  if (onSettingsRoute !== prevOnSettings) {
    setPrevOnSettings(onSettingsRoute);
    if (onSettingsRoute) {
      setSettingsOpen(true);
    }
  }

  return (
    <nav aria-label={nav.ariaLabel} className="flex h-full flex-col overflow-y-auto px-3 pb-6 pt-2">
      {groups.map((group) => {
        if (group.key === "settings") {
          return (
            <div key={group.key} className="mt-2 border-t border-ivory-200 pt-1">
              <button
                type="button"
                aria-expanded={settingsOpen}
                onClick={() => setSettingsOpen((prev) => !prev)}
                className="flex w-full items-center justify-between rounded-lg px-3 pb-1.5 pt-3 text-xs font-semibold uppercase tracking-wide text-ink-500 transition-colors hover:text-sage-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
              >
                <span>{group.label}</span>
                <NavIcon
                  name="chevron"
                  className={cn(
                    "h-4 w-4 transition-transform duration-200",
                    settingsOpen ? "rotate-180" : "rotate-0",
                  )}
                />
              </button>
              {settingsOpen ? (
                <div className="flex flex-col gap-0.5">
                  {group.items.map((item) => (
                    <NavLink key={item.href} item={item} active={isActive(pathname, item.href)} />
                  ))}
                </div>
              ) : null}
            </div>
          );
        }

        return (
          <div key={group.key}>
            <SectionLabel>{group.label}</SectionLabel>
            <div className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <NavLink key={item.href} item={item} active={isActive(pathname, item.href)} />
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

export function MobileNav({ role, nav }: { role?: Role; nav: Messages["nav"] }) {
  const pathname = usePathname();
  const { groups, all } = useNavGroups(nav, role);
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

  const extraHrefs = new Set(extras.map((i) => i.href));
  const moreGroups = groups
    .map((group) => ({
      key: group.key,
      label: group.label,
      items: group.items.filter((i) => extraHrefs.has(i.href)),
    }))
    .filter((g) => g.items.length > 0);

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
                "relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium transition-all duration-150 ease-out active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500",
                active ? "text-sage-700" : "text-ink-500 hover:text-sage-700",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-1 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-sage-600 transition-all duration-200 ease-out",
                  active ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0",
                )}
              />
              <NavIcon
                name={item.icon}
                className={cn("transition-colors duration-150", active ? "text-sage-600" : "text-ink-500")}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        {extras.length > 0 && (() => {
          const moreActive = extras.some((i) => isActive(pathname, i.href));
          return (
            <button
              ref={moreButtonRef}
              type="button"
              aria-expanded={open}
              aria-haspopup="dialog"
              aria-label={nav.openMenu}
              onClick={() => setOpen(true)}
              className={cn(
                "relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium transition-all duration-150 ease-out active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500",
                moreActive ? "text-sage-700" : "text-ink-500 hover:text-sage-700",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-1 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-sage-600 transition-all duration-200 ease-out",
                  moreActive || open ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0",
                )}
              />
              <NavIcon name="more" className={cn("transition-colors duration-150", moreActive ? "text-sage-600" : "text-ink-500")} />
              <span className="truncate">{nav.more}</span>
            </button>
          );
        })()}
      </nav>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="animate-backdrop-in absolute inset-0 bg-ink-900/40"
            onClick={closeSheet}
            aria-hidden="true"
          />
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label={nav.openMenu}
            className="animate-sheet-up absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-ivory-300 bg-white pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-8px_32px_rgb(43_47_51_/_0.16)]"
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
                <div key={group.key}>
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
