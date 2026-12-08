import { useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { ApiUnavailablePage } from '@/components/ApiUnavailablePage';
import { FullPageSpinner } from '@/components/FullPageSpinner';
import { loginPath } from './redirect';
import { useSession } from './session';

/**
 * Himoyalangan sahifalar: kirmagan bo'lsa — kirish sahifasi (`next` bilan, kirgach shu sahifaga qaytadi).
 * Sessiya ish paytida yo'qolsa, joriy sahifa ochiq qoladi (oyna «qaytadan kiring» deydi),
 * keyingi o'tishda esa kirish sahifasi ochiladi.
 */
export function RequireAuth() {
  const { state, retry } = useSession();
  const location = useLocation();
  // Sessiya qaysi sahifada turganda yo'qolgani (o'sha sahifa ochiq qoladi)
  const lost = state.status === 'authenticated' ? state.lost : null;
  const [lostAt, setLostAt] = useState<string | null>(null);
  if (lost && lostAt === null) setLostAt(location.key);
  if (!lost && lostAt !== null) setLostAt(null);
  const lostKey = lost ? (lostAt ?? location.key) : null;

  switch (state.status) {
    case 'loading':
      return <FullPageSpinner />;
    case 'unavailable':
      return <ApiUnavailablePage error={state.error} onRetry={retry} />;
    case 'anonymous':
      return <Navigate to={state.reason === 'logout' ? '/login' : loginPath(location)} replace />;
    case 'authenticated':
      if (lost && lostKey !== location.key) return <Navigate to={loginPath(location, lost)} replace />;
      return <Outlet />;
  }
}
