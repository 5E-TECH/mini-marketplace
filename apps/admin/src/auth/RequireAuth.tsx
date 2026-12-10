import { useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { ApiUnavailablePage } from '@/components/ApiUnavailablePage';
import { FullPageSpinner } from '@/components/FullPageSpinner';
import { hasUnsavedChanges } from '@/hooks/leave-guard';
import { loginPath } from './redirect';
import { useSession } from './session';

/**
 * Himoyalangan sahifalar: kirmagan bo'lsa — kirish sahifasi (`next` bilan, kirgach shu sahifaga qaytadi).
 * Sessiya ish paytida yo'qolsa, joriy sahifa ochiq qoladi (oyna «qaytadan kiring» deydi),
 * keyingi o'tishda esa kirish sahifasi ochiladi. Saqlanmagan forma bo'lsa, shu sahifa ichidagi o'tish
 * (`?tab=ru` kabi — ogohlantirish oynasi chiqmaydigan) sahifani yopmaydi: ma'lumot ogohlantirishsiz yo'qolmasin.
 */
export function RequireAuth() {
  const { state, retry } = useSession();
  const location = useLocation();
  // Sessiya qaysi sahifada turganda yo'qolgani (o'sha sahifa ochiq qoladi)
  const lost = state.status === 'authenticated' ? state.lost : null;
  const [lostAt, setLostAt] = useState<{ key: string; pathname: string } | null>(null);
  if (lost && lostAt === null) setLostAt({ key: location.key, pathname: location.pathname });
  if (!lost && lostAt !== null) setLostAt(null);
  const lostPlace = lost ? (lostAt ?? location) : null;
  const leaveLostPage =
    lostPlace !== null &&
    lostPlace.key !== location.key &&
    (lostPlace.pathname !== location.pathname || !hasUnsavedChanges());

  switch (state.status) {
    case 'loading':
      return <FullPageSpinner />;
    case 'unavailable':
      return <ApiUnavailablePage error={state.error} onRetry={retry} />;
    case 'anonymous':
      return (
        <Navigate
          to={
            state.reason === 'logout'
              ? '/login'
              : loginPath(location, state.reason === 'expired' ? 'expired' : undefined)
          }
          replace
        />
      );
    case 'authenticated':
      if (lost && leaveLostPage) return <Navigate to={loginPath(location, lost)} replace />;
      return <Outlet />;
  }
}
