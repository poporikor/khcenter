"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { BrandLoader } from "@/components/brand-loader";

const emptySubscribe = () => () => {};

export interface BrandLoaderOverlayProps {
  label: string;
}

/**
 * Viewport-fixed overlay for BrandLoader. Portals into document.body after
 * hydration so ancestor transforms/filters/animations (e.g. PageTransition)
 * cannot hijack the position: fixed containing block.
 */
export function BrandLoaderOverlay({ label }: BrandLoaderOverlayProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const overlay = (
    <div
      data-brand-loader-overlay
      className="pointer-events-none fixed inset-0 z-50 flex h-dvh items-center justify-center p-4"
    >
      <div className="rounded-2xl border border-ivory-300/90 bg-ivory/90 px-7 py-6 shadow-soft backdrop-blur-[2px]">
        <BrandLoader size="lg" label={label} showLabel />
      </div>
    </div>
  );

  if (!isClient) {
    return overlay;
  }

  return createPortal(overlay, document.body);
}
