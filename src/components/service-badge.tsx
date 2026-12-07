import type * as React from "react";
import { cn } from "@/lib/utils";
import { serviceBadgeClass } from "@/lib/service-profile-rules";

export function ServiceBadge({
  badgeKey,
  className,
  ...props
}: React.ComponentProps<"span"> & { badgeKey: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        serviceBadgeClass(badgeKey),
        className,
      )}
      {...props}
    />
  );
}
