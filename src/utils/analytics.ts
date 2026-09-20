// Lightweight Google Analytics 4 helper.
//
// The gtag snippet is in index.html and only sets send_page_view: true on
// real production hosts (localhost, preview hosts, and E2B sandboxes are
// disabled). Because this is an SPA, the default gtag page-view only fires
// on the initial HTML load — we have to send route changes ourselves via
// gtag('event', 'page_view', ...). Safe to call even if gtag failed to load
// (ad blocker) or analytics is disabled for this host.

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __gaDisabled?: boolean;
  }
}

export function trackPageView(path: string, title?: string) {
  if (typeof window === 'undefined') return;
  if (window.__gaDisabled) return;
  if (typeof window.gtag !== 'function') return;
  window.gtag('event', 'page_view', {
    page_path: path,
    page_title: title ?? document.title,
    page_location: window.location.origin + path,
  });
}
