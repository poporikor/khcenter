"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SectionDisclosure({
  title,
  meta,
  children,
  className,
}: {
  title: string;
  meta?: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(true);
  const contentId = useId();
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 640px)");
    const sync = () => setOpen(desktop.matches);
    sync();
    desktop.addEventListener("change", sync);
    return () => desktop.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (contentRef.current) contentRef.current.inert = !open;
  }, [open]);

  return (
    <section className={cn("rounded-xl border border-ivory-300 bg-card shadow-soft", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl px-5 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ivory sm:px-6"
      >
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-lg font-semibold text-ink-900">{title}</span>
          {meta ? <span className="text-sm tabular-nums text-ink-700">{meta}</span> : null}
        </span>
        <span
          aria-hidden
          className={cn(
            "shrink-0 text-lg text-ink-700 transition-transform",
            open ? "rotate-180" : "",
          )}
        >
          ▾
        </span>
      </button>
      <div
        id={contentId}
        ref={contentRef}
        aria-hidden={!open}
        className={cn(
          "border-t border-ivory-200 p-5 sm:p-6",
          !open && "h-0 overflow-hidden border-t-0 p-0",
        )}
      >
        {children}
      </div>
    </section>
  );
}
