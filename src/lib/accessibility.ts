export const PINCH_ZOOM_COOKIE = "kh_pinch_zoom";
export const PINCH_ZOOM_EVENT = "kh-pinch-zoom-change";

export function isPinchZoomCookieAllowed(value: string | undefined | null): boolean {
  return value === "1";
}

export function buildViewportContent(allowed: boolean): string {
  return allowed
    ? "width=device-width, initial-scale=1, viewport-fit=cover"
    : "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover";
}
