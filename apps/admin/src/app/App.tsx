import { createBrowserRouter, RouterProvider } from 'react-router';
import { SessionProvider } from '@/auth/session';
import { AppProviders } from './AppProviders';
import { createAppRoutes } from './routes';

const router = createBrowserRouter(createAppRoutes());

export function App() {
  return (
    <AppProviders>
      <SessionProvider>
        <RouterProvider router={router} />
      </SessionProvider>
    </AppProviders>
  );
}
