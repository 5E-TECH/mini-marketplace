import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from '@/app/AppProviders';
import { createAppRoutes } from '@/app/routes';
import { SessionProvider } from '@/auth/session';
import { NoWave } from './no-wave';

/** Butun ilova (marshrutlar, sessiya, Ant Design) — xotiradagi router bilan */
export function renderApp(path = '/') {
  const router = createMemoryRouter(createAppRoutes(), { initialEntries: [path] });
  const utils = render(
    <NoWave>
      <AppProviders>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </AppProviders>
    </NoWave>,
  );
  const location = () => `${router.state.location.pathname}${router.state.location.search}`;
  return { router, location, ...utils };
}
