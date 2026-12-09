import { Outlet, ScrollRestoration, type RouteObject } from 'react-router';
import { LOGIN_PATH } from '@/auth/redirect';
import { RequireAuth } from '@/auth/RequireAuth';
import { RequireRole } from '@/auth/RequireRole';
import { FullPageSpinner } from '@/components/FullPageSpinner';
import { UnsavedChangesBlocker } from '@/hooks/UnsavedChangesBlocker';
import { AdminLayout } from '@/layout/AdminLayout';
import { MORE_PATH } from '@/layout/BottomNav';
import { NavigationProgress } from '@/layout/NavigationProgress';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RESET_PATH } from '@/pages/auth/paths';
import { MorePage } from '@/pages/MorePage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RootError, RouteError } from '@/pages/RouteError';
import { SECTIONS } from './sections';

function Root() {
  return (
    <>
      <ScrollRestoration />
      <NavigationProgress />
      <UnsavedChangesBlocker />
      <Outlet />
    </>
  );
}

/**
 * Marshrutlar: /login va /login/reset (parolni tiklash) ochiq; qolgani — kirgan admin uchun qobiq ichida.
 * Bo'limlar `SECTIONS` dan (rol tekshiruvi bilan), noma'lum manzil — qobiq ichida 404.
 */
export function createAppRoutes(): RouteObject[] {
  return [
    {
      element: <Root />,
      errorElement: <RootError />,
      hydrateFallbackElement: <FullPageSpinner />,
      children: [
        { path: LOGIN_PATH, element: <LoginPage /> },
        {
          path: RESET_PATH,
          lazy: async () => ({ Component: (await import('@/pages/auth/ResetPasswordPage')).default }),
        },
        {
          element: <RequireAuth />,
          children: [
            {
              element: <AdminLayout />,
              children: [
                {
                  errorElement: <RouteError />,
                  children: [
                    ...Object.values(SECTIONS).map<RouteObject>((section) => ({
                      path: section.path,
                      element: <RequireRole roles={section.roles} />,
                      children: section.routes,
                    })),
                    { path: MORE_PATH, element: <MorePage /> },
                    { path: '/ui-kit', lazy: async () => ({ Component: (await import('@/pages/UiKitPage')).default }) },
                    {
                      path: '/ui-kit/editor',
                      lazy: async () => ({ Component: (await import('@/components/editor/EditorDemoPage')).default }),
                    },
                    { path: '*', element: <NotFoundPage /> },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ];
}
