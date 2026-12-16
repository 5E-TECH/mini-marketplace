'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertIcon, OfflineIcon } from '@/components/icons';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import { checkConnection, useOnline } from '@/lib/network/online';
import { useRetryOnReconnect } from '@/lib/network/retry';
import { confirmOnline, showOfflineNotice } from './FeedbackLayer';
import { announce } from './toast';

/** «Qayta urinish» javobsiz qolsa (so'rov osilib qoldi) — tugma shuncha vaqtdan keyin yana faol */
const RETRY_PENDING_MS = 15_000;

interface ErrorStateProps {
  error: unknown;
  /** Next `error.tsx` dagi `retry()`: segmentni serverdan qayta oladi va chizadi */
  retry: () => void;
  className?: string;
}

/**
 * Sahifa xatosi (API 500, javob kelmadi, internet uzildi): oq ekran o'rniga tushunarli xabar, «Qayta urinish» va
 * bosh sahifaga havola. Ekran o'quvchi xatoni darhol eshitadi (umumiy `alert` hududi orqali). Internet uzilgan
 * bo'lsa — «Internet aloqasi yoʻq» va boshqa ikonka; qaytganda sahifa o'zi qayta urinadi.
 *
 * Tab sarlavhasi xabar bilan bir xil: «Sahifani ochib boʻlmadi — Tarvuz market». `error.tsx` metadata bera olmaydi,
 * sahifa esa o'z sarlavhasini (kategoriya nomi) bergan bo'lishi mumkin (mazmun oqimda xato berdi) — React `<title>`
 * ni head'ga o'zi ko'taradi.
 */
export function ErrorState({ error, retry, className }: ErrorStateProps) {
  const locale = useLocale();
  const t = useT();
  const online = useOnline();
  /** Bosilgan «Qayta urinish» javobini kutyapti; yana xato bo'lsa — yangi `error` keladi va tugma qaytadi */
  const [pending, setPending] = useState<unknown>(null);
  const title = online ? t('error.title') : t('error.offline');

  useEffect(() => {
    console.error(error);
  }, [error]);

  // Bir marta — chizilganda (har yangi xatoda komponent qaytadan chiziladi); internet holati o'zgarsa qayta emas
  const announced = useRef(false);
  useEffect(() => {
    if (announced.current) return;
    announced.current = true;
    announce(title, { assertive: true });
  }, [title]);

  /**
   * Joriy urinish (shu `error` uchun): `token` — aloqa tekshiruvi natijasi faqat oxirgi urinishniki hisoblanadi;
   * `retried` — `retry()` chaqirildi, javob kutilyapti (yana chaqirilmaydi)
   */
  const attempt = useRef<{ error: unknown; token: number; retried: boolean } | null>(null);
  const tokens = useRef(0);

  useEffect(() => {
    if (pending === null) return;
    const timer = setTimeout(() => {
      attempt.current = null;
      setPending(null);
    }, RETRY_PENDING_MS);
    return () => clearTimeout(timer);
  }, [pending]);

  /** Sahifani serverdan qayta oladi (shu xato uchun bir marta); kutilayotgan aloqa tekshiruvi endi eskirgan */
  const retryPage = () => {
    const now = attempt.current;
    if (now && now.error === error && now.retried) return;
    attempt.current = { error, token: ++tokens.current, retried: true };
    setPending(error);
    retry();
  };
  // Internet qaytdi — `FeedbackLayer` aloqani tekshirib bo'ldi: darhol. Tugma bosilgan tekshiruv hali javobsiz bo'lsa
  // ham — tasdiqlangan aloqa ustun (aks holda sahifa qayta so'ralmasdi, kech kelgan xato esa oflayn xabarini qaytarardi)
  useRetryOnReconnect(true, retryPage);

  /*
   * Tugma: avval aloqa tekshiriladi (`/healthz`). Aloqa yo'q paytda Next ning `retry()` i sahifani ololmay brauzerning
   * oflayn sahifasiga o'tib ketardi — buning o'rniga «Internet aloqasi yoʻq» xabari qayta o'qiladi, sahifa joyida.
   */
  const run = () => {
    // Tekshiruv yoki qayta urinish ketyapti
    if (attempt.current?.error === error) return;
    const token = ++tokens.current;
    attempt.current = { error, token, retried: false };
    setPending(error);
    void checkConnection().then((ok) => {
      // Eskirgan: aloqa boshqa yo'l bilan tasdiqlanib, sahifa allaqachon qayta so'raldi (yoki 15 s o'tdi)
      if (attempt.current?.token !== token) return;
      if (ok) {
        retryPage();
        // Oflayn xabari ko'rsatilgan bo'lsa — «tiklandi» (boshqa xato bergan so'rovlar ham qayta)
        confirmOnline();
        return;
      }
      attempt.current = null;
      setPending(null);
      // Xabar qayta o'qiladi; brauzer «onlayn» desa (server qayta ishga tushyapti) — `FeedbackLayer` o'zi qayta
      // tekshiradi: aloqa tiklansa xabar yopiladi va sahifa qayta so'raladi
      showOfflineNotice();
    });
  };

  const busy = pending !== null && pending === error;
  const digest = error && typeof error === 'object' && 'digest' in error ? String(error.digest) : null;

  return (
    <div className={className}>
      <title>{`${title} — ${t('meta.siteName')}`}</title>
      <EmptyState
        as="h1"
        variant="page"
        icon={online ? <AlertIcon size={48} /> : <OfflineIcon size={48} />}
        title={title}
        text={t('error.text')}
        actions={
          <>
            <Button onClick={run} aria-busy={busy || undefined} block className="sm:w-auto">
              {busy ? t('feedback.retrying') : t('common.retry')}
            </Button>
            <ButtonLink href={localePath(locale)} variant="outline" block className="sm:w-auto">
              {t('error.toHome')}
            </ButtonLink>
          </>
        }
      />
      {digest && <p className="mt-6 text-center text-caption text-muted">{t('error.code', { code: digest })}</p>}
    </div>
  );
}
