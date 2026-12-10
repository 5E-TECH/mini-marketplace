import { Button, Result } from 'antd';
import { useEffect, useState } from 'react';
import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router';
import { ApiError } from '@/api/client';
import { ErrorCode } from '@/api/types';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ForbiddenPage } from './ForbiddenPage';
import { NotFoundPage } from './NotFoundPage';

/**
 * Sahifa bo'lagi (JS yoki uning CSS'i) yuklanmadi. Sababi: yangi versiya chiqib eski bo'lak serverda qolmagan
 * yoki internet uzilgan — brauzer ikkalasida ham bir xil xabar beradi, shuning uchun `diagnoseChunk` aniqlaydi.
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /dynamically imported module|Importing a module script failed|Failed to fetch module|error loading dynamically|Unable to preload CSS/i.test(
    error.message,
  );
}

/** Xato matnidagi bo'lak manzili — faqat shu saytniki (boshqa manzilga so'rov yuborilmaydi) */
export function chunkUrl(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const match = /(https?:\/\/[^\s'"]+|\/[^\s'"]+\.(?:js|mjs|css|tsx?|jsx))/.exec(error.message);
  if (!match?.[1]) return null;
  try {
    const url = new URL(match[1], window.location.origin);
    return url.origin === window.location.origin ? url.href : null;
  } catch {
    return null;
  }
}

/** `deploy` — bo'lak serverda yo'q (yangi versiya); `network` — fayl bor yoki serverga yetib bo'lmadi; `unknown` — manzil yo'q */
export type ChunkProblem = 'deploy' | 'network' | 'unknown';

export async function diagnoseChunk(error: unknown, signal?: AbortSignal): Promise<ChunkProblem> {
  const url = chunkUrl(error);
  if (!url) return 'unknown';
  try {
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store', signal });
    return response.status === 404 || response.status === 410 ? 'deploy' : 'network';
  } catch {
    return 'network';
  }
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

const CHUNK_TEXT = {
  offline: {
    title: 'Internet aloqasi yoʻq',
    subTitle: 'Sahifa yuklanmadi. Ulanish tiklangach sahifani yangilang.',
  },
  deploy: {
    title: 'Panel yangilandi',
    subTitle: 'Panelning yangi versiyasi chiqdi. Davom etish uchun sahifani yangilang.',
  },
  network: {
    title: 'Sahifa yuklanmadi',
    subTitle: 'Aloqa uzilib qolgan boʻlishi mumkin. Sahifani yangilab koʻring.',
  },
  unknown: {
    title: 'Sahifa yuklanmadi',
    subTitle: 'Aloqa uzilgan yoki panel yangilangan boʻlishi mumkin. Sahifani yangilang.',
  },
} as const;

/** Bo'lak yuklanmadi: internet yo'q / yangi versiya / aloqa uzildi — har biriga o'z xabari */
function ChunkErrorContent({ error }: { error: unknown }) {
  const online = useOnline();
  const [problem, setProblem] = useState<ChunkProblem>('unknown');

  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    void diagnoseChunk(error, controller.signal).then((next) => {
      if (!controller.signal.aborted) setProblem(next);
    });
    return () => controller.abort();
  }, [error, online]);

  const text = CHUNK_TEXT[online ? problem : 'offline'];
  useDocumentTitle(online && problem === 'deploy' ? 'Yangi versiya' : 'Sahifa yuklanmadi');
  return (
    <Result
      status={online && problem === 'deploy' ? 'info' : 'warning'}
      title={<h1 className="adm-result-title">{text.title}</h1>}
      subTitle={text.subTitle}
      extra={
        // Internet yo'qda yangilash ilovani brauzerning «oflayn» sahifasiga almashtirib qo'yardi
        <Button type="primary" disabled={!online} onClick={() => window.location.reload()}>
          Sahifani yangilash
        </Button>
      }
    />
  );
}

function ErrorContent({ error }: { error: unknown }) {
  const navigate = useNavigate();
  useDocumentTitle('Xato yuz berdi');
  return (
    <Result
      status="error"
      title={<h1 className="adm-result-title">Sahifada xato yuz berdi</h1>}
      subTitle="Sahifani yangilab koʻring. Xato takrorlansa, dasturchiga xabar bering."
      extra={[
        <Button key="reload" type="primary" onClick={() => window.location.reload()}>
          Sahifani yangilash
        </Button>,
        <Button key="home" onClick={() => navigate('/')}>
          Dashboardga qaytish
        </Button>,
      ]}
    >
      {import.meta.env.DEV && error instanceof Error ? <pre className="adm-error-details">{error.stack}</pre> : null}
    </Result>
  );
}

function AnyError({ error }: { error: unknown }) {
  return isChunkLoadError(error) ? <ChunkErrorContent error={error} /> : <ErrorContent error={error} />;
}

/** Sahifa ma'lumoti rolga yopiq (API 403) — «Ruxsat yoʻq», umumiy xato emas */
function isForbidden(error: unknown): boolean {
  if (isRouteErrorResponse(error)) return error.status === 403;
  return error instanceof ApiError && error.status === 403 && error.code === ErrorCode.Forbidden;
}

/** Bo'lim sahifasidagi xato — menyu joyida qoladi, oq ekran bo'lmaydi. */
export function RouteError() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  if (isForbidden(error)) return <ForbiddenPage />;
  return <AnyError error={error} />;
}

/** Qobiqning o'zidagi xato (eng oxirgi to'siq) — butun ekran. */
export function RootError() {
  const error = useRouteError();
  return (
    <div className="adm-fullpage">
      <div className="adm-fullpage__inner">
        <AnyError error={error} />
      </div>
    </div>
  );
}
