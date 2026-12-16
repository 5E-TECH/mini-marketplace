import { Alert, Button } from 'antd';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { fetchAlerts, type AdminAlert } from '@/api/alerts';
import { useSession } from '@/auth/session';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { fullTime } from '@/sections/settings/format';

/** Ogohlantirishlar shuncha vaqtda bir tekshiriladi (oyna ko'rinib turganda); oyna qaytganda — darhol */
export const ALERTS_POLL_MS = 60_000;

/** API `section` → tuzatiladigan joy: Sozlamalardagi karta (Administrator uchun havola) */
export const ALERT_PLACE: Readonly<Record<string, { to: string; label: string }>> = {
  'settings.telegram': { to: '/settings#settings-telegram', label: 'Telegram sozlamalarini ochish' },
  'settings.meta': { to: '/settings#settings-meta', label: 'Meta sozlamalarini ochish' },
  'feeds.meta': { to: '/settings#settings-meta', label: 'Katalog feed holatini ochish' },
};

export const MANAGER_HINT = 'Administratorga xabar bering';

/** Sozlamalar sahifasida bu muammolar o'z kartalarida (Meta, Telegram) ko'rinadi — Administratorga tepada takrorlanmaydi */
const SETTINGS_PATH = '/settings';

const alertKey = (alert: AdminAlert) => `${alert.code}|${alert.since ?? ''}`;

/**
 * Tizim ogohlantirishlari (BE-11 C, META-03 TC7, META-04 C): Telegram xabarlari yuborilmayapti, Conversions API
 * hodisalarni Meta'ga yetkazmayapti, katalog feed yangilanmayapti. Har bo'lim tepasida, ikkala rolga:
 * Administratorga — tuzatish joyiga havola, Menejerga — «Administratorga xabar bering» (Sozlamalar unga yopiq).
 * Oyna ko'rinib turganda har daqiqada, oyna qaytganda, internet ulanganda va Sozlamalardan chiqilganda yangilanadi.
 * Yopilgani shu oynada qayta chiqmaydi; muammo qaytadan boshlansa (boshqa `since`) — yana chiqadi.
 * Telefonda (≤ 899 px) bitta ixcham qator (sarlavha va «Batafsil»): to'liq matnlar uzilish paytida 2–3 ta bo'lib,
 * dashboarddagi «Javob kutayotgan» tugmasini birinchi ekrandan surib yuborardi (ADM-03 S).
 */
export function SystemAlerts() {
  const { state } = useSession();
  const active = state.status === 'authenticated' && !state.lost;
  const role = state.status === 'authenticated' ? state.admin.role : null;
  const { pathname } = useLocation();
  const onSettings = pathname === SETTINGS_PATH;
  const mobile = useIsMobile();
  // «Batafsil»/«Yigʻish» shu blokni ochib-yopadi (aria-controls)
  const listId = useId();
  const [alerts, setAlerts] = useState<AdminAlert[]>([]);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  // Telefonda to'liq matnlar ochilganmi («Batafsil»)
  const [expanded, setExpanded] = useState(false);
  const inFlight = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    fetchAlerts(controller.signal).then(
      (next) => {
        if (controller.signal.aborted) return;
        // Ro'yxat o'zgarmagan bo'lsa (odatda bo'sh) qobiq qayta chizilmaydi
        setAlerts((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
        // Hammasi tuzaldi — keyingi muammo telefonda yana ixcham chiqadi
        if (!next.length) setExpanded(false);
      },
      // Xatoda oxirgi ma'lum ro'yxat qoladi; aloqa uzilgani haqida qobiq alohida xabar beradi
      () => undefined,
    );
  }, []);

  useEffect(() => {
    if (!active) return;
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
      inFlight.current?.abort();
    };
  }, [active, refresh]);

  // Sozlamalarda tuzatilgan bo'lishi mumkin — chiqilganda darhol tekshiriladi (bir daqiqa eski xabar turmasin)
  const wasOnSettings = useRef(onSettings);
  useEffect(() => {
    if (wasOnSettings.current && !onSettings && active) refresh();
    wasOnSettings.current = onSettings;
  }, [onSettings, active, refresh]);

  if (!active || !role) return null;
  // Administrator Sozlamalarda xatoni o'z kartasida ko'radi; Menejerga u yerda «Ruxsat yoʻq» — unga tepada qoladi
  const visible = alerts.filter(
    (alert) => !dismissed.has(alertKey(alert)) && !(onSettings && role === 'ADMIN' && alert.section in ALERT_PLACE),
  );
  if (!visible.length) return null;

  const dismiss = (list: AdminAlert[]) => {
    setDismissed((previous) => {
      const next = new Set(previous);
      for (const alert of list) next.add(alertKey(alert));
      return next;
    });
    if (list.length >= visible.length) setExpanded(false);
  };

  if (mobile && !expanded) {
    const [first] = visible as [AdminAlert, ...AdminAlert[]];
    return (
      <section id={listId} className="adm-system-alerts" aria-label="Tizim ogohlantirishlari">
        <Alert
          key={visible.map(alertKey).join(',')}
          className="adm-system-alert adm-system-alert--compact"
          type={visible.some((alert) => alert.level === 'error') ? 'error' : 'warning'}
          showIcon
          title={visible.length > 1 ? `${first.title} · yana ${visible.length - 1} ta` : first.title}
          action={
            <Button
              type="link"
              size="small"
              className="adm-system-alert__toggle"
              aria-expanded={false}
              aria-controls={listId}
              onClick={() => setExpanded(true)}
            >
              Batafsil
            </Button>
          }
          closable={{ 'aria-label': visible.length > 1 ? 'Ogohlantirishlarni yopish' : 'Ogohlantirishni yopish' }}
          onClose={() => dismiss(visible)}
        />
      </section>
    );
  }

  return (
    <section id={listId} className="adm-system-alerts" aria-label="Tizim ogohlantirishlari">
      {visible.map((alert) => {
        const place = role === 'ADMIN' ? ALERT_PLACE[alert.section] : undefined;
        return (
          <Alert
            key={alertKey(alert)}
            className="adm-system-alert"
            type={alert.level === 'error' ? 'error' : 'warning'}
            showIcon
            title={alert.title}
            description={
              <>
                <span>
                  {alert.message}
                  {alert.since ? ` (${fullTime(alert.since)} dan beri)` : ''}
                </span>
                {place ? (
                  <Link to={place.to} className="adm-system-alert__fix">
                    {place.label}
                  </Link>
                ) : role === 'MANAGER' && !alert.selfHealing ? (
                  // Vaqtinchalik uzilishda (Telegram cheklagan) Administrator ham hech narsa tuzatmaydi — tizim o'zi kutib yuboradi
                  <strong className="adm-system-alert__fix">{MANAGER_HINT}</strong>
                ) : null}
              </>
            }
            closable={{ 'aria-label': 'Ogohlantirishni yopish' }}
            onClose={() => dismiss([alert])}
          />
        );
      })}
      {mobile ? (
        <Button
          type="link"
          size="small"
          className="adm-system-alert__toggle adm-system-alerts__collapse"
          aria-expanded
          aria-controls={listId}
          onClick={() => setExpanded(false)}
        >
          Yigʻish
        </Button>
      ) : null}
    </section>
  );
}
