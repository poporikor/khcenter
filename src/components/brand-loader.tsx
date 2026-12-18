import { useId } from "react";
import { cn } from "@/lib/utils";

export type BrandLoaderSize = "sm" | "md" | "lg";

const SIZE_CLASS: Record<BrandLoaderSize, string> = {
  sm: "h-5 w-5",
  md: "h-10 w-10",
  lg: "h-14 w-14",
};

export interface BrandLoaderProps {
  size?: BrandLoaderSize;
  label?: string;
  showLabel?: boolean;
  className?: string;
}

/**
 * Brand loading indicator using the 3-line ribbon B mark with a flowing
 * left-to-right sage green gradient. Respects `prefers-reduced-motion`.
 */
export function BrandLoader({
  size = "md",
  label,
  showLabel = false,
  className,
}: BrandLoaderProps) {
  const uid = useId().replace(/:/g, "");
  const maskId = `kh-brand-mask-${uid}`;
  const gradId = `kh-brand-grad-${uid}`;

  return (
    <div
      role={label ? "status" : undefined}
      aria-live={label ? "polite" : undefined}
      aria-busy={label ? "true" : undefined}
      className={cn(
        "inline-flex items-center justify-center gap-2.5",
        showLabel && "flex-col gap-3",
        className,
      )}
    >
      <svg
        viewBox="0 0 64 72"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={cn("shrink-0 select-none", SIZE_CLASS[size])}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#33503F" />
            <stop offset="12.5%" stopColor="#6F9B7D" />
            <stop offset="25%" stopColor="#A8C9AF" />
            <stop offset="37.5%" stopColor="#4C7460" />
            <stop offset="50%" stopColor="#33503F" />
            <stop offset="62.5%" stopColor="#6F9B7D" />
            <stop offset="75%" stopColor="#A8C9AF" />
            <stop offset="87.5%" stopColor="#4C7460" />
            <stop offset="100%" stopColor="#33503F" />
          </linearGradient>

          <mask id={maskId}>
            {/* Slanted rounded B ribbon silhouette */}
            <path
              d="M24.5 8H42.5C51.8 8 57.5 13.6 56.4 21.8C55.7 27.2 52 31.3 46.2 33.4C52.8 35.6 56.2 41.2 54.8 48.8C53 58.6 44.8 64 33.2 64H13.5C8.2 64 5.4 60 6.8 54.8L17.2 15.6C18.5 10.8 20.6 8 24.5 8Z"
              fill="white"
            />
            {/* Three ribbon line cutouts */}
            <rect x="21.5" y="15.5" width="23.5" height="5" rx="2.5" fill="black" />
            <rect x="19" y="23.5" width="18.5" height="5" rx="2.5" fill="black" />
            <rect x="16.5" y="31.5" width="14" height="5" rx="2.5" fill="black" />
            {/* Lower bowl counter cutout */}
            <rect
              x="26.5"
              y="43.5"
              width="14.5"
              height="9.5"
              rx="4.75"
              transform="rotate(-10 33.75 48.25)"
              fill="black"
            />
          </mask>
        </defs>

        <g mask={`url(#${maskId})`}>
          <rect
            x="0"
            y="0"
            width="128"
            height="72"
            fill={`url(#${gradId})`}
            className="animate-brand-gradient"
          />
        </g>
      </svg>

      {label ? (
        <span className={showLabel ? "text-sm font-medium text-ink-700" : "sr-only"}>
          {label}
        </span>
      ) : null}
    </div>
  );
}
