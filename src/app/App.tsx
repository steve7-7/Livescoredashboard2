import { useEffect } from 'react';
import { AuthProvider } from './context/AuthContext';
import AppLayout from './components/sports/AppLayout';
import { captureReferralFromUrl } from './services/referrals';

export default function App() {
  // Capture a referral code from the URL (?ref=CODE) once at app start so it
  // survives navigation and can be claimed after the visitor signs up.
  useEffect(() => {
    captureReferralFromUrl();
  }, []);

  return (
    <AuthProvider>
      <AppLayout />
    </AuthProvider>
  );
}
