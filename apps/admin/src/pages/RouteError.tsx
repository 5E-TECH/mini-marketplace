import { Button, Result } from 'antd';
import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { NotFoundPage } from './NotFoundPage';

/** Yangi versiya chiqqanda eski sahifa bo'lagi serverda qolmaydi — import xatosi */
export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /dynamically imported module|Importing a module script failed|Failed to fetch module|error loading dynamically/i.test(
    error.message,
  );
}

function ErrorContent({ error }: { error: unknown }) {
  const navigate = useNavigate();
  const chunk = isChunkLoadError(error);
  useDocumentTitle(chunk ? 'Yangi versiya' : 'Xato yuz berdi');
  return (
    <Result
      status={chunk ? 'info' : 'error'}
      title={<h1 className="adm-result-title">{chunk ? 'Panel yangilandi' : 'Sahifada xato yuz berdi'}</h1>}
      subTitle={
        chunk
          ? 'Panelning yangi versiyasi chiqdi. Davom etish uchun sahifani yangilang.'
          : 'Sahifani yangilab koʻring. Xato takrorlansa, dasturchiga xabar bering.'
      }
      extra={[
        <Button key="reload" type="primary" onClick={() => window.location.reload()}>
          Sahifani yangilash
        </Button>,
        chunk ? null : (
          <Button key="home" onClick={() => navigate('/')}>
            Dashboardga qaytish
          </Button>
        ),
      ]}
    >
      {import.meta.env.DEV && error instanceof Error ? <pre className="adm-error-details">{error.stack}</pre> : null}
    </Result>
  );
}

/** Bo'lim sahifasidagi xato — menyu joyida qoladi, oq ekran bo'lmaydi. */
export function RouteError() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  return <ErrorContent error={error} />;
}

/** Qobiqning o'zidagi xato (eng oxirgi to'siq) — butun ekran. */
export function RootError() {
  const error = useRouteError();
  return (
    <div className="adm-fullpage">
      <div className="adm-fullpage__inner">
        <ErrorContent error={error} />
      </div>
    </div>
  );
}
