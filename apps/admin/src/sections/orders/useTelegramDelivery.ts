import { useEffect, useState } from 'react';
import { fetchTelegramDelivery, type NewOrdersDelivery } from '@/api/alerts';
import { useSession } from '@/auth/session';
import { ALERTS_POLL_MS } from '@/layout/SystemAlerts';

/**
 * Yangi buyurtma xabari hozir Telegram guruhga boryaptimi — Buyurtmalar sahifasi sarlavhasi uchun. Tepadagi tizim
 * ogohlantirishlari bilan bir xil mezon va oraliqda yangilanadi: qizil «Telegram xabarlari yuborilmayapti» ostida
 * sarlavha «xabar boradi» demaydi. `null` — hali nomaʼlum (yoki so'rov o'tmadi) — hech narsa va'da qilinmaydi.
 * Sessiya yo'qolsa so'rash to'xtaydi («Sessiya tugadi» qayta-qayta ochilmasin), qayta kirilgach darhol yangilanadi.
 */
export function useTelegramDelivery(enabled: boolean): NewOrdersDelivery | null {
  const { state } = useSession();
  const active = enabled && state.status === 'authenticated' && !state.lost;
  const [delivery, setDelivery] = useState<NewOrdersDelivery | null>(null);

  useEffect(() => {
    if (!active) return;
    let inFlight: AbortController | null = null;
    const refresh = () => {
      inFlight?.abort();
      const controller = new AbortController();
      inFlight = controller;
      fetchTelegramDelivery(controller.signal).then(
        (next) => {
          if (!controller.signal.aborted) setDelivery(next);
        },
        // Xatoda oxirgi maʼlum holat qoladi; aloqa uzilgani haqida qobiq alohida xabar beradi
        () => undefined,
      );
    };
    refresh();
    const onTick = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const timer = window.setInterval(onTick, ALERTS_POLL_MS);
    document.addEventListener('visibilitychange', onTick);
    window.addEventListener('online', onTick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onTick);
      window.removeEventListener('online', onTick);
      inFlight?.abort();
    };
  }, [active]);

  return delivery;
}
