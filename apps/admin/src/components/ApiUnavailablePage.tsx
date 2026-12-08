import { Button, Result } from 'antd';
import { errorMessage, isUnavailable } from '@/api/client';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Logo } from './Logo';

/**
 * Ilova ochilganda API'ga yetib bo'lmadi — oq ekran o'rniga tushunarli xabar.
 * Sessiya qatlami har 15 soniyada va internet qaytganda o'zi qayta urinadi.
 */
export function ApiUnavailablePage({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  useDocumentTitle('Server bilan aloqa yoʻq');
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  const title = offline
    ? 'Internet aloqasi yoʻq'
    : isUnavailable(error)
      ? 'Server bilan aloqa yoʻq'
      : 'Panelni ochib boʻlmadi';
  const subTitle = offline
    ? 'Internet ulanishini tekshiring. Aloqa tiklangach panel oʻzi ochiladi.'
    : isUnavailable(error)
      ? 'Server hozir javob bermayapti. Birozdan keyin oʻzi qayta urinadi yoki «Qayta urinish» tugmasini bosing.'
      : errorMessage(error);
  return (
    <div className="adm-fullpage">
      <div className="adm-fullpage__inner">
        <Logo tone="dark" />
        <Result
          status="warning"
          title={<h1 className="adm-result-title">{title}</h1>}
          subTitle={subTitle}
          extra={
            <Button type="primary" size="large" onClick={onRetry}>
              Qayta urinish
            </Button>
          }
        />
      </div>
    </div>
  );
}
