import { useEffect } from 'react';
import { AppProviders } from './AppProviders';
import { RouterProvider } from 'react-router';
import { router } from './routes';
import { captureReferralFromUrl } from './services/referrals';

export default function App() {
  // Capture a referral code from the URL (?ref=CODE) once at app start so it
  // survives navigation and can be claimed after the visitor signs up.
  useEffect(() => {
    captureReferralFromUrl();
  }, []);

  return (
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
