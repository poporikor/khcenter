"use client";

import { useEffect } from "react";
import {
  buildViewportContent,
  isPinchZoomCookieAllowed,
  PINCH_ZOOM_COOKIE,
  PINCH_ZOOM_EVENT,
} from "@/lib/accessibility";

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function applyPinchZoomToDocument(allowed: boolean) {
  document.documentElement.dataset.pinchZoom = allowed ? "on" : "off";

  let meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "viewport";
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", buildViewportContent(allowed));
}

export function setPinchZoomPreference(allowed: boolean) {
  document.cookie = `${PINCH_ZOOM_COOKIE}=${allowed ? "1" : "0"};path=/;max-age=31536000;samesite=lax`;
  applyPinchZoomToDocument(allowed);
  window.dispatchEvent(new CustomEvent(PINCH_ZOOM_EVENT, { detail: { allowed } }));
}

export function AccessibilityViewportSync({ initialAllowed }: { initialAllowed: boolean }) {
  useEffect(() => {
    const cookieVal = readCookie(PINCH_ZOOM_COOKIE);
    const resolved = cookieVal !== null ? isPinchZoomCookieAllowed(cookieVal) : initialAllowed;
    applyPinchZoomToDocument(resolved);

    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ allowed?: boolean }>).detail;
      if (typeof detail?.allowed === "boolean") {
        applyPinchZoomToDocument(detail.allowed);
      }
    };
    window.addEventListener(PINCH_ZOOM_EVENT, onChange);
    return () => window.removeEventListener(PINCH_ZOOM_EVENT, onChange);
  }, [initialAllowed]);

  return null;
}
