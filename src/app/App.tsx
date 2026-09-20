import { useEffect } from 'react';
import { AppProviders } from './AppProviders';
import { RouterProvider } from 'react-router';
import { router } from './routes';
import { ErrorBoundary } from './components/ErrorBoundary';
import { captureReferralFromUrl } from './services/referrals';
import { trackPageView } from '@/utils/analytics';

export default function App() {
  // Capture a referral code from the URL (?ref=CODE) once at app start so it
  // survives navigation and can be claimed after the visitor signs up.
  useEffect(() => {
    captureReferralFromUrl();
  }, []);

  // Fire a GA4 page_view on every SPA navigation. react-router exposes
  // subscribe() on the router instance, which fires on every location change
  // including back/forward — exactly what we need without mounting another
  // component tree.
  useEffect(() => {
    // Initial page view (the gtag config call only fires on production hosts;
    // on localhost/previews trackPageView is a no-op).
    trackPageView(window.location.pathname + window.location.search);

    return router.subscribe((state) => {
      const loc = state.location;
      trackPageView(loc.pathname + loc.search);
    });
  }, []);

  return (
    // Outermost safety net: if the shell itself fails to render, the user gets a
    // recoverable message instead of a blank page. Route-level failures are
    // handled closer to the page — see RouteErrorBoundary in AppLayout.
    <ErrorBoundary>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </ErrorBoundary>
  );
}
