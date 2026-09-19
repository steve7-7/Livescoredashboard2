import { useEffect } from 'react';
import { AppProviders } from './AppProviders';
import { RouterProvider } from 'react-router';
import { router } from './routes';
import { ErrorBoundary } from './components/ErrorBoundary';
import { captureReferralFromUrl } from './services/referrals';

export default function App() {
  // Capture a referral code from the URL (?ref=CODE) once at app start so it
  // survives navigation and can be claimed after the visitor signs up.
  useEffect(() => {
    captureReferralFromUrl();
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
