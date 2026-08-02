import { AuthProvider } from './context/AuthContext';
import { AlertsProvider } from './context/AlertsContext';
import { RouterProvider } from 'react-router';
import { router } from './routes';

export default function App() {
  return (
    <AuthProvider>
      <AlertsProvider>
        <RouterProvider router={router} />
      </AlertsProvider>
    </AuthProvider>
  );
}
