import { BrandLoader } from "@/components/brand-loader";
import { cn } from "@/lib/utils";

export interface BrandLoadingScreenProps {
  label: string;
  fullPage?: boolean;
  className?: string;
}

const PULSE_IVORY = "animate-pulse motion-reduce:animate-none bg-ivory-200/70";
const PULSE_SAGE = "animate-pulse motion-reduce:animate-none bg-sage-50/70";

/**
 * Combines a Sage Ivory page-structure skeleton backdrop with the centered
 * BrandLoader overlay so transitions feel grounded and responsive.
 */
export function BrandLoadingScreen({
  label,
  fullPage = false,
  className,
}: BrandLoadingScreenProps) {
  return (
    <div
      className={cn(
        "relative w-full",
        fullPage
          ? "min-h-screen bg-ivory"
          : "min-h-[60vh]",
        className,
      )}
    >
      <div
        className={cn(
          "relative w-full",
          fullPage && "mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10",
        )}
      >
        {/* Background skeleton matching typical app dashboard/workspace layout */}
        <div
          aria-hidden="true"
          className="pointer-events-none select-none space-y-6 opacity-90"
        >
          {/* Top title bar */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2.5">
              <div className={cn("h-8 w-44 rounded-lg", PULSE_IVORY)} />
              <div className={cn("h-4 w-72 max-w-full rounded", PULSE_SAGE)} />
            </div>
            <div className={cn("h-10 w-28 rounded-full", PULSE_SAGE)} />
          </div>

          {/* 4-column summary / step cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-ivory-300/80 bg-white/80 p-4 shadow-soft"
              >
                <div className={cn("h-3.5 w-16 rounded", PULSE_IVORY)} />
                <div
                  className={cn(
                    "mt-3 h-7 w-20 rounded-lg",
                    idx % 2 === 0 ? PULSE_SAGE : PULSE_IVORY,
                  )}
                />
                <div className={cn("mt-2.5 h-3 w-24 rounded", PULSE_IVORY)} />
              </div>
            ))}
          </div>

          {/* 2-column list & form cards */}
          <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
            {/* Left list card */}
            <div className="rounded-xl border border-ivory-300/80 bg-white/80 p-5 shadow-soft sm:p-6">
              <div className={cn("h-5 w-36 rounded", PULSE_IVORY)} />
              <div className={cn("mt-2 h-4 w-56 max-w-full rounded", PULSE_SAGE)} />
              <div className="mt-5 space-y-3">
                {[0, 1, 2, 3].map((row) => (
                  <div
                    key={row}
                    className="flex items-center justify-between gap-3 rounded-lg border border-ivory-200/80 bg-sage-50/40 p-3.5"
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className={cn("h-4 w-40 max-w-full rounded", PULSE_IVORY)} />
                      <div className={cn("h-3 w-28 rounded", PULSE_SAGE)} />
                    </div>
                    <div className={cn("h-6 w-16 shrink-0 rounded-full", PULSE_IVORY)} />
                  </div>
                ))}
              </div>
            </div>

            {/* Right form card */}
            <div className="rounded-xl border border-ivory-300/80 bg-white/80 p-5 shadow-soft sm:p-6">
              <div className={cn("h-5 w-32 rounded", PULSE_IVORY)} />
              <div className={cn("mt-2 h-4 w-44 max-w-full rounded", PULSE_SAGE)} />
              <div className="mt-5 space-y-4">
                {[0, 1, 2].map((field) => (
                  <div key={field} className="space-y-1.5">
                    <div className={cn("h-3.5 w-20 rounded", PULSE_IVORY)} />
                    <div className={cn("h-10 w-full rounded-lg", PULSE_SAGE)} />
                  </div>
                ))}
                <div className={cn("mt-2 h-10 w-full rounded-full", PULSE_IVORY)} />
              </div>
            </div>
          </div>
        </div>

        {/* Centered BrandLoader overlay (fixed to viewport so it stays centered regardless of page length/scroll) */}
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="rounded-2xl border border-ivory-300/90 bg-ivory/90 px-7 py-6 shadow-soft backdrop-blur-[2px]">
            <BrandLoader size="lg" label={label} showLabel />
          </div>
        </div>
      </div>
    </div>
  );
}
