import { Alert, Button } from 'antd';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { apiEvents, isReachable } from '@/api/client';
import { useSession } from '@/auth/session';

/**
 * Ish paytida aloqa uzilsa — tepada xabar (oq ekran yoki jim xato o'rniga).
 * Internet yo'q (`offline`) yoki server javob bermayapti (so'rov tarmoq xatosi / 502–504 bilan tugadi).
 */
export function ConnectionBanner() {
  const { revalidate } = useSession();
  const [online, setOnline] = useState(() => navigator.onLine);
  // Klientdagi holatdan: qobiq qayta chizilsa ham (masalan kirish sahifasidan «Orqaga») server o'chiqligi bilinadi
  const reachable = useSyncExternalStore(apiEvents.reachability.subscribe, isReachable);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  if (online && reachable) return null;

  const retry = async () => {
    setChecking(true);
    await revalidate({ force: true });
    setChecking(false);
  };

  return (
    <Alert
      className="adm-connection-alert"
      type="error"
      showIcon
      role="alert"
      title={online ? 'Server bilan aloqa yoʻq' : 'Internet aloqasi yoʻq'}
      description={
        online
          ? 'Maʼlumotlar yangilanmayapti. Kiritganlaringizni saqlashdan oldin aloqa tiklanishini kuting.'
          : 'Ulanish tiklangach maʼlumotlar oʻzi yangilanadi.'
      }
      action={
        online ? (
          <Button onClick={() => void retry()} loading={checking}>
            Qayta urinish
          </Button>
        ) : null
      }
    />
  );
}
