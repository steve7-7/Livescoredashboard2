import { useEffect } from 'react';
import { AuthProvider } from './context/AuthContext';
import { AlertsProvider } from './context/AlertsContext';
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
    <AuthProvider>
      <AlertsProvider>
        <RouterProvider router={router} />
      </AlertsProvider>
    </AuthProvider>
  );
}
