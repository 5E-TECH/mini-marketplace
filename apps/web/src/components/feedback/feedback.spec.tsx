import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import LocaleError from '@/app/[locale]/error';
import SiteError from '@/app/[locale]/(site)/error';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import { pendingRetries, registerRetry, retryAll } from '@/lib/network/retry';
import { ErrorState } from './ErrorState';
import { blockedOfflineLink, FeedbackLayer, OFFLINE_TOAST_ID } from './FeedbackLayer';
import {
  ANNOUNCEMENT_MS,
  announce,
  dismissToast,
  getToastState,
  pauseToasts,
  resetToasts,
  resumeToasts,
  showToast,
  TOAST_DURATION,
  TOAST_LIMIT,
} from './toast';
import { avoidLift } from './Toaster';

const nav = vi.hoisted(() => ({ pathname: '/uz/catalog' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));

const wrap = (node: ReactNode, locale: Locale = 'uz') => (
  <I18nProvider locale={locale} messages={getMessages(locale)}>
    {node}
  </I18nProvider>
);

const region = () => screen.getByRole('region', { name: 'Bildirishnomalar' });
const queryRegion = () => screen.queryByRole('region', { name: 'Bildirishnomalar' });
/** Doimiy e'lon hududlari (bildirishnoma kartochkalarining o'zida rol yo'q) */
const politeRegion = () => document.querySelector<HTMLElement>('div[role="status"][aria-atomic="false"]')!;
const alertRegion = () => document.querySelector<HTMLElement>('div[role="alert"][aria-atomic="false"]')!;
const titles = () => getToastState().toasts.map((toast) => toast.title);

let online = true;
function setOnline(value: boolean) {
  online = value;
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
  online = true;
  nav.pathname = '/uz/catalog';
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  resetToasts();
});

afterEach(() => {
  act(() => resetToasts());
  // Testdan qolgan qayta urinishlar keyingisiga o'tmasin
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/* ---------- Navbat (store) ---------- */

describe('bildirishnomalar navbati', () => {
  it('muvaffaqiyat — 4 s da o‘zi yopiladi va «status» hududida o‘qiladi (nom bilan)', () => {
    showToast({ title: 'Savatga qoʻshildi', description: 'Kuzgi kurtka, qora' });
    expect(titles()).toEqual(['Savatga qoʻshildi']);
    expect(getToastState().polite.map((item) => item.text)).toEqual(['Savatga qoʻshildi. Kuzgi kurtka, qora']);
    expect(getToastState().assertive).toEqual([]);
    vi.advanceTimersByTime(TOAST_DURATION - 1);
    expect(titles()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(titles()).toEqual([]);
  });

  it('xato — o‘zi yopilmaydi, «Yopish» bor, «alert» hududida o‘qiladi', () => {
    const id = showToast({ kind: 'error', title: 'Savat toʻla' });
    expect(getToastState().toasts[0]).toMatchObject({
      kind: 'error',
      icon: 'alert',
      duration: null,
      dismissible: true,
    });
    expect(getToastState().assertive.map((item) => item.text)).toEqual(['Savat toʻla']);
    vi.advanceTimersByTime(60_000);
    expect(titles()).toEqual(['Savat toʻla']);
    dismissToast(id);
    expect(titles()).toEqual([]);
  });

  it('bir xil id — o‘sha joyida yangilanadi, vaqt qaytadan boshlanadi (5 marta bosish = 1 bildirishnoma)', () => {
    showToast({ id: 'a', title: 'Birinchi' });
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(TOAST_DURATION - 500);
      showToast({ id: 'cart:7', title: 'Savatga qoʻshildi' });
    }
    // «Birinchi» allaqachon yopildi, savat bildirishnomasi bitta va hali turibdi
    expect(titles()).toEqual(['Savatga qoʻshildi']);
    vi.advanceTimersByTime(TOAST_DURATION - 1);
    expect(titles()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(titles()).toEqual([]);
  });

  it('C: 5 ta ketma-ket — ekranda ≤ 3 ta, eng eskisi (o‘zi yopiladiganlardan) chiqadi, xato qoladi', () => {
    showToast({ kind: 'error', title: 'Xato' });
    for (const title of ['1', '2', '3', '4']) showToast({ title });
    expect(TOAST_LIMIT).toBe(3);
    expect(titles()).toEqual(['Xato', '3', '4']);
    // Chiqarib yuborilganlarning vaqti ham to'xtagan — keyin bo'sh joyni «yopmaydi»
    vi.advanceTimersByTime(TOAST_DURATION);
    expect(titles()).toEqual(['Xato']);
  });

  it('e’lonlar: bir xil matn 1 s ichida — bir marta; keyin yana; 7 s dan keyin hududdan olib tashlanadi', () => {
    for (let i = 0; i < 5; i++) showToast({ id: 'cart:7', title: 'Savatga qoʻshildi' });
    expect(getToastState().polite).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    showToast({ id: 'cart:7', title: 'Savatga qoʻshildi' });
    expect(getToastState().polite).toHaveLength(2);
    vi.advanceTimersByTime(ANNOUNCEMENT_MS);
    expect(getToastState().polite).toEqual([]);
  });

  it('silent — ko‘rinadi, lekin o‘qilmaydi; announce — bildirishnomasiz e’lon', () => {
    showToast({ kind: 'error', title: 'Tekshirilmoqda…', silent: true });
    expect(getToastState().assertive).toEqual([]);
    announce('Sahifani ochib boʻlmadi', { assertive: true });
    announce('');
    expect(getToastState().assertive.map((item) => item.text)).toEqual(['Sahifani ochib boʻlmadi']);
    expect(getToastState().polite).toEqual([]);
  });

  it('pause/resume (WCAG 2.2.1): sabablar tugaguncha to‘xtaydi, keyin qolgan vaqtdan davom etadi', () => {
    showToast({ title: 'Salom' });
    vi.advanceTimersByTime(1000);
    pauseToasts('hover');
    pauseToasts('focus');
    vi.advanceTimersByTime(20_000);
    resumeToasts('hover');
    vi.advanceTimersByTime(20_000);
    expect(titles()).toEqual(['Salom']);
    resumeToasts('focus');
    vi.advanceTimersByTime(TOAST_DURATION - 1001);
    expect(titles()).toEqual(['Salom']);
    vi.advanceTimersByTime(1);
    expect(titles()).toEqual([]);
  });

  it('to‘xtatilgan paytda kelgan bildirishnoma ham kutadi', () => {
    pauseToasts('hidden');
    showToast({ title: 'Yangi' });
    vi.advanceTimersByTime(30_000);
    expect(titles()).toEqual(['Yangi']);
    resumeToasts('hidden');
    vi.advanceTimersByTime(TOAST_DURATION);
    expect(titles()).toEqual([]);
  });
});

/* ---------- Toaster (ko'rinish, ekran o'quvchi, klaviatura) ---------- */

describe('Toaster', () => {
  it('TC1: «Savatga qoʻshildi» + «Savatga oʻtish» havolasi; kartochkada rol yo‘q, o‘qish — doimiy hududda', () => {
    render(wrap(<FeedbackLayer />));
    expect(queryRegion()).not.toBeInTheDocument();
    expect(politeRegion()).toBeInTheDocument();
    expect(alertRegion()).toBeInTheDocument();
    act(() => {
      showToast({
        id: 'cart:13',
        title: 'Savatga qoʻshildi',
        description: 'Kuzgi kurtka, qora',
        action: { label: 'Savatga oʻtish', href: '/uz/cart' },
      });
    });
    const card = within(region()).getByRole('listitem');
    expect(card).toHaveTextContent('Savatga qoʻshildi');
    expect(card).toHaveTextContent('Kuzgi kurtka, qora');
    expect(within(card).getByRole('link', { name: 'Savatga oʻtish' })).toHaveAttribute('href', '/uz/cart');
    expect(within(card).queryByRole('button', { name: 'Yopish' })).not.toBeInTheDocument();
    expect(within(region()).queryByRole('status')).not.toBeInTheDocument();
    expect(politeRegion()).toHaveTextContent('Savatga qoʻshildi. Kuzgi kurtka, qora');
    act(() => vi.advanceTimersByTime(TOAST_DURATION));
    expect(queryRegion()).not.toBeInTheDocument();
  });

  it('ru: hudud va «Yopish» tarjima qilingan', () => {
    render(wrap(<FeedbackLayer />, 'ru'));
    act(() => {
      showToast({ kind: 'error', title: 'Корзина заполнена' });
    });
    expect(screen.getByRole('region', { name: 'Уведомления' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Закрыть' })).toBeInTheDocument();
    expect(alertRegion()).toHaveTextContent('Корзина заполнена');
  });

  it('C: 5 ta ketma-ket — ro‘yxatda 3 ta alohida element, har biri o‘z joyida', () => {
    render(wrap(<FeedbackLayer />));
    act(() => {
      for (const title of ['Bir', 'Ikki', 'Uch', 'Toʻrt', 'Besh']) showToast({ title });
    });
    const items = within(region()).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Uch', 'Toʻrt', 'Besh']);
    expect(new Set(items.map((item) => item.dataset.toastId)).size).toBe(3);
  });

  it('sichqoncha ustida — vaqt to‘xtaydi, chiqqanda davom etadi', () => {
    render(wrap(<FeedbackLayer />));
    act(() => {
      showToast({ title: 'Havola nusxalandi' });
    });
    fireEvent.pointerEnter(region());
    act(() => vi.advanceTimersByTime(10_000));
    expect(region()).toHaveTextContent('Havola nusxalandi');
    fireEvent.pointerLeave(region());
    act(() => vi.advanceTimersByTime(TOAST_DURATION));
    expect(queryRegion()).not.toBeInTheDocument();
  });

  it('klaviatura: fokus ichida vaqt to‘xtaydi, Esc yopadi, fokus kelgan joyiga qaytadi', () => {
    render(
      wrap(
        <>
          <button type="button">Savatga qoʻshish</button>
          <FeedbackLayer />
        </>,
      ),
    );
    const origin = screen.getByRole('button', { name: 'Savatga qoʻshish' });
    origin.focus();
    act(() => {
      showToast({ title: 'Savatga qoʻshildi', action: { label: 'Savatga oʻtish', href: '/uz/cart' } });
    });
    const link = within(region()).getByRole('link', { name: 'Savatga oʻtish' });
    fireEvent.focusIn(link, { relatedTarget: origin });
    link.focus();
    act(() => vi.advanceTimersByTime(10_000));
    expect(region()).toBeInTheDocument();
    fireEvent.keyDown(link, { key: 'Escape' });
    expect(queryRegion()).not.toBeInTheDocument();
    expect(origin).toHaveFocus();
  });

  it('xato bildirishnomasi: «Yopish» bosilsa yo‘qoladi', () => {
    render(wrap(<FeedbackLayer />));
    act(() => {
      showToast({ kind: 'error', title: 'Savat toʻla' });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Yopish' }));
    expect(queryRegion()).not.toBeInTheDocument();
  });

  it('sahifa yashirin (boshqa tab) — vaqt to‘xtaydi', () => {
    let visibility: DocumentVisibilityState = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    render(wrap(<FeedbackLayer />));
    act(() => {
      showToast({ title: 'Savatga qoʻshildi' });
    });
    visibility = 'hidden';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(30_000);
    });
    expect(region()).toBeInTheDocument();
    visibility = 'visible';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(TOAST_DURATION);
    });
    expect(queryRegion()).not.toBeInTheDocument();
  });

  it('havola tugmasi («Savatga oʻtish») bosilsa — bildirishnoma yopiladi', () => {
    render(wrap(<FeedbackLayer />));
    act(() => {
      showToast({ title: 'Savatga qoʻshildi', action: { label: 'Savatga oʻtish', href: '/uz/cart' } });
    });
    const link = within(region()).getByRole('link', { name: 'Savatga oʻtish' });
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    expect(queryRegion()).not.toBeInTheDocument();
  });

  it('boshqa sahifaga o‘tilganda — eski bildirishnomalar yopiladi, oflayn xabari qoladi', () => {
    const { rerender } = render(wrap(<FeedbackLayer />));
    setOnline(false);
    act(() => {
      showToast({ kind: 'error', title: 'Savat toʻla' });
      showToast({ title: 'Savatga qoʻshildi' });
    });
    expect(titles()).toEqual(['Internet aloqasi yoʻq', 'Savat toʻla', 'Savatga qoʻshildi']);
    nav.pathname = '/uz/cart';
    rerender(wrap(<FeedbackLayer />));
    expect(titles()).toEqual(['Internet aloqasi yoʻq']);
  });

  it('WCAG 2.2.1: klaviaturadan chaqirilgan harakatli bildirishnoma o‘zi yopilmaydi («Yopish» bor); sichqonchadan — 4 s', () => {
    render(wrap(<FeedbackLayer />));
    fireEvent.keyDown(window, { key: 'Enter' });
    act(() => {
      showToast({ id: 'cart:1', title: 'Savatga qoʻshildi', action: { label: 'Savatga oʻtish', href: '/uz/cart' } });
    });
    act(() => vi.advanceTimersByTime(60_000));
    expect(region()).toHaveTextContent('Savatga qoʻshildi');
    fireEvent.click(within(region()).getByRole('button', { name: 'Yopish' }));
    expect(queryRegion()).not.toBeInTheDocument();
    // Harakatsiz bildirishnoma («Havola nusxalandi») klaviaturadan ham 4 s
    act(() => {
      showToast({ title: 'Havola nusxalandi' });
    });
    act(() => vi.advanceTimersByTime(TOAST_DURATION));
    expect(queryRegion()).not.toBeInTheDocument();
    fireEvent.pointerDown(window);
    act(() => {
      showToast({ id: 'cart:1', title: 'Savatga qoʻshildi', action: { label: 'Savatga oʻtish', href: '/uz/cart' } });
    });
    expect(within(region()).queryByRole('button', { name: 'Yopish' })).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(TOAST_DURATION));
    expect(queryRegion()).not.toBeInTheDocument();
  });

  it('fokus qaytishi: o‘chirilayotganda `focusout` kelsa ham (Chromium) — kelgan joyiga', () => {
    render(
      wrap(
        <>
          <button type="button">Savatga qoʻshish</button>
          <FeedbackLayer />
        </>,
      ),
    );
    const origin = screen.getByRole('button', { name: 'Savatga qoʻshish' });
    origin.focus();
    act(() => {
      showToast({ id: 'full', kind: 'error', title: 'Savat toʻla' });
    });
    const close = within(region()).getByRole('button', { name: 'Yopish' });
    fireEvent.focusIn(close, { relatedTarget: origin });
    close.focus();
    act(() => {
      // Chromium: element o'chirilayotgan paytda `focusout` (relatedTarget yo'q)
      fireEvent.focusOut(close, { relatedTarget: null });
      dismissToast('full');
    });
    expect(origin).toHaveFocus();
  });

  it('fokus bildirishnomadan ataylab boshqa joyga o‘tgan bo‘lsa — keyin yopilganda sakramaydi', () => {
    render(
      wrap(
        <>
          <button type="button">Savatga qoʻshish</button>
          <input aria-label="Qidiruv" />
          <FeedbackLayer />
        </>,
      ),
    );
    const origin = screen.getByRole('button', { name: 'Savatga qoʻshish' });
    const search = screen.getByRole('textbox', { name: 'Qidiruv' });
    act(() => {
      showToast({ id: 'full', kind: 'error', title: 'Savat toʻla' });
    });
    const close = within(region()).getByRole('button', { name: 'Yopish' });
    fireEvent.focusIn(close, { relatedTarget: origin });
    close.focus();
    fireEvent.focusOut(close, { relatedTarget: search });
    search.focus();
    act(() => dismissToast('full'));
    expect(search).toHaveFocus();
  });

  it('3 ta xato ekranda turganda yangi bildirishnoma — o‘zi chiqib ketmaydi, eng eski xato chiqadi', () => {
    for (const title of ['Xato 1', 'Xato 2', 'Xato 3']) showToast({ kind: 'error', title });
    showToast({ title: 'Savatga qoʻshildi' });
    expect(titles()).toEqual(['Xato 2', 'Xato 3', 'Savatga qoʻshildi']);
  });

  it('sahifa fon tabda ochilgan — vaqt birinchi `visibilitychange` gacha ham to‘xtaydi', () => {
    let visibility: DocumentVisibilityState = 'hidden';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    render(wrap(<FeedbackLayer />));
    act(() => {
      showToast({ title: 'Savatga qoʻshildi' });
      vi.advanceTimersByTime(30_000);
    });
    expect(region()).toBeInTheDocument();
    visibility = 'visible';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(TOAST_DURATION);
    });
    expect(queryRegion()).not.toBeInTheDocument();
  });

  it('modal oyna (mobil menyu) ochiq — bildirishnoma va e’lon hududlari oyna ichida (aks holda inert)', async () => {
    render(
      wrap(
        <>
          <dialog aria-label="Menyu">
            <a href="/uz/catalog/kiyim">Kiyim</a>
          </dialog>
          <FeedbackLayer />
        </>,
      ),
    );
    const dialog = screen.getByRole('dialog', { hidden: true }) as HTMLDialogElement;
    // jsdom'da `showModal()` yo'q — `open` atributi bilan ochilgan oyna modal deb olinadi
    const matches = Element.prototype.matches;
    dialog.matches = ((selector: string) =>
      selector === ':modal' ? dialog.open : matches.call(dialog, selector)) as typeof dialog.matches;
    await act(async () => {
      dialog.setAttribute('open', '');
      await Promise.resolve();
    });
    setOnline(false);
    expect(dialog).toContainElement(region());
    const regionsInDialog = dialog.querySelectorAll('div[role="alert"][aria-atomic="false"]');
    expect(regionsInDialog).toHaveLength(1);
    expect(regionsInDialog[0]).toHaveTextContent('Internet aloqasi yoʻq');
    await act(async () => {
      dialog.removeAttribute('open');
      await Promise.resolve();
    });
    expect(dialog).not.toContainElement(region());
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
  });

  it('harakatni kamaytirish: kirish animatsiyasi faqat motion-safe', () => {
    render(wrap(<FeedbackLayer />));
    act(() => {
      showToast({ title: 'Salom' });
    });
    const item = within(region()).getByRole('listitem');
    expect(item.className).toContain('motion-safe:animate-[toast-in');
    expect(item.className).not.toMatch(/(^|\s)animate-/);
  });
});

/* ---------- Pastki tugmani yopmaslik (S) ---------- */

describe('avoidLift — bildirishnoma pastki tugma ustiga ko‘tariladi', () => {
  const rect = (top: number, bottom: number, left = 0, right = 390) =>
    ({ top, bottom, left, right, width: right - left, height: bottom - top, x: left, y: top }) as DOMRect;

  function avoid(box: DOMRect, attrs: Record<string, string> = {}, style: Partial<CSSStyleDeclaration> = {}) {
    const element = document.createElement('div');
    element.setAttribute('data-toast-avoid', '');
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    Object.assign(element.style, style);
    element.getBoundingClientRect = () => box;
    document.body.append(element);
    return element;
  }

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // 390×844 ekran: bildirishnoma pastdan 16 px, balandligi 60
  const stack = rect(768, 828, 16, 374);

  it('pastdagi «Savatga qoʻshish» tugmasi ustiga: tugma tepasi − 12 px', () => {
    avoid(rect(776, 828));
    expect(avoidLift(stack, 0, 844)).toBe(828 - 776 + 12);
  });

  it('klaviatura ochiq (ko‘rinadigan qism 544 px gacha): kamida klaviatura ustiga; undagi ixcham tugma ustiga ham', () => {
    // Pastdagi asosiy tugma klaviatura ostida — hisobga olinmaydi
    avoid(rect(776, 828));
    expect(avoidLift(stack, 300, 544)).toBe(300);
    // Klaviatura ustidagi ixcham «Buyurtma berish» (data-toast-avoid)
    avoid(rect(480, 536));
    expect(avoidLift(stack, 300, 544)).toBe(828 - 480 + 12);
  });

  it('to‘siq yo‘q, ekran tepasida, yon tomonda, yashirin yoki inert — hisobga olinmaydi', () => {
    expect(avoidLift(stack, 0, 844)).toBe(0);
    avoid(rect(100, 300));
    avoid(rect(776, 828, 380, 420));
    avoid(rect(776, 828), {}, { display: 'none' });
    avoid(rect(776, 828), {}, { visibility: 'hidden' });
    avoid(rect(776, 828), {}, { opacity: '0' });
    const inert = document.createElement('div');
    inert.setAttribute('inert', '');
    document.body.append(inert);
    inert.append(avoid(rect(776, 828)));
    avoid(rect(0, 0));
    expect(avoidLift(stack, 0, 844)).toBe(0);
  });

  it('zanjir: panel ustiga ko‘tarilgach suzuvchi tugmaga tegsa — uning ustiga ham', () => {
    avoid(rect(790, 828));
    // Asl joyda tegmaydi (756 ≤ 768 − 12), panel ustiga (−50) chiqqanda tegadi
    avoid(rect(700, 756, 318, 374));
    expect(avoidLift(stack, 0, 844)).toBe(828 - 700 + 12);
  });

  it('ko‘tarilgan joyda ham tegmaydigan to‘siq — e’tiborsiz', () => {
    avoid(rect(790, 828));
    avoid(rect(560, 600, 318, 374));
    expect(avoidLift(stack, 0, 844)).toBe(828 - 790 + 12);
  });
});

/* ---------- Internet uzilishi (TC3) ---------- */

describe('FeedbackLayer — internet uzilsa', () => {
  it('TC3: «Internet aloqasi yoʻq» (o‘zi yopilmaydi, alert); qaytsa — «tiklandi» va xato so‘rovlar qayta yuboriladi', () => {
    const retry = vi.fn();
    const unregister = registerRetry(retry);
    render(wrap(<FeedbackLayer />));
    setOnline(false);
    const card = within(region()).getByRole('listitem');
    expect(card).toHaveTextContent('Internet aloqasi yoʻq');
    expect(within(card).getByRole('button', { name: 'Qayta urinish' })).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Yopish' })).not.toBeInTheDocument();
    expect(alertRegion()).toHaveTextContent('Internet aloqasi yoʻq');
    act(() => vi.advanceTimersByTime(60_000));
    expect(region()).toHaveTextContent('Internet aloqasi yoʻq');
    expect(retry).not.toHaveBeenCalled();

    setOnline(true);
    expect(retry).toHaveBeenCalledTimes(1);
    expect(titles()).toEqual(['Internet aloqasi tiklandi']);
    expect(politeRegion()).toHaveTextContent('Internet aloqasi tiklandi');
    act(() => vi.advanceTimersByTime(TOAST_DURATION));
    expect(queryRegion()).not.toBeInTheDocument();
    unregister();
  });

  it('ru: «Нет подключения к интернету» → «Подключение восстановлено»', () => {
    render(wrap(<FeedbackLayer />, 'ru'));
    const ru = () => screen.getByRole('region', { name: 'Уведомления' });
    setOnline(false);
    expect(within(ru()).getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
    expect(ru()).toHaveTextContent('Нет подключения к интернету');
    setOnline(true);
    expect(ru()).toHaveTextContent('Подключение восстановлено');
  });

  it('«Qayta urinish» hali oflayn — «Tekshirilmoqda…» (o‘qilmaydi), keyin xabar qayta o‘qiladi', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    render(wrap(<FeedbackLayer />));
    setOnline(false);
    act(() => vi.advanceTimersByTime(2000));
    fireEvent.click(within(region()).getByRole('button', { name: 'Qayta urinish' }));
    expect(within(region()).getByRole('button', { name: 'Tekshirilmoqda…' })).toBeInTheDocument();
    expect(getToastState().assertive).toHaveLength(1);
    // Ikkinchi bosish — tekshiruv tugaguncha e'tiborsiz
    fireEvent.click(within(region()).getByRole('button', { name: 'Tekshirilmoqda…' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(within(region()).getByRole('button', { name: 'Qayta urinish' })).toBeInTheDocument();
    expect(getToastState().assertive.map((item) => item.text)).toEqual([
      'Internet aloqasi yoʻq',
      'Internet aloqasi yoʻq',
    ]);
    // `navigator.onLine === false` — so'rov yuborilmaydi
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('«Qayta urinish»: brauzer onlayn deydi va /healthz javob beradi — tiklandi, qayta urinishlar ishga tushadi', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', fetchSpy);
    const retry = vi.fn();
    const unregister = registerRetry(retry);
    render(wrap(<FeedbackLayer />));
    setOnline(false);
    // `online` hodisasi kelmay qoldi (ba'zi brauzerlar) — foydalanuvchi o'zi bosadi
    online = true;
    fireEvent.click(within(region()).getByRole('button', { name: 'Qayta urinish' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(fetchSpy).toHaveBeenCalledWith('/healthz', expect.objectContaining({ cache: 'no-store' }));
    expect(titles()).toEqual(['Internet aloqasi tiklandi']);
    expect(retry).toHaveBeenCalledTimes(1);
    unregister();
  });

  it('«Qayta urinish»: /healthz javob bermadi — xabar joyida qoladi', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    render(wrap(<FeedbackLayer />));
    setOnline(false);
    online = true;
    fireEvent.click(within(region()).getByRole('button', { name: 'Qayta urinish' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(getToastState().toasts.map((toast) => toast.id)).toEqual([OFFLINE_TOAST_ID]);
    expect(within(region()).getByRole('button', { name: 'Qayta urinish' })).toBeInTheDocument();
  });

  it('oflayn paytda sayt ichidagi havola sahifadan chiqarmaydi (ma’lumot yo‘qolmaydi), xabar qayta chiqadi', () => {
    render(
      wrap(
        <>
          <a href="/uz/product/kuzgi-kurtka">Kurtka</a>
          <FeedbackLayer />
        </>,
      ),
    );
    setOnline(false);
    act(() => dismissToast(OFFLINE_TOAST_ID));
    const link = screen.getByRole('link', { name: 'Kurtka' });
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      link.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(region()).toHaveTextContent('Internet aloqasi yoʻq');
  });

  it('oflayn paytda qidiruv formasi yuborilmaydi; onlayn — yuboriladi', () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      wrap(
        <>
          <form role="search" onSubmit={onSubmit}>
            <input aria-label="Qidiruv" defaultValue="kurtka" />
          </form>
          <FeedbackLayer />
        </>,
      ),
    );
    setOnline(false);
    act(() => dismissToast(OFFLINE_TOAST_ID));
    fireEvent.submit(screen.getByRole('search'));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(region()).toHaveTextContent('Internet aloqasi yoʻq');
    expect(screen.getByRole('textbox', { name: 'Qidiruv' })).toHaveValue('kurtka');
    setOnline(true);
    fireEvent.submit(screen.getByRole('search'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe('blockedOfflineLink', () => {
  function check(html: string, init: MouseEventInit = {}) {
    document.body.innerHTML = html;
    let result: boolean | undefined;
    const record = (event: MouseEvent) => {
      result = blockedOfflineLink(event);
    };
    const stop = (event: MouseEvent) => event.preventDefault();
    window.addEventListener('click', record, true);
    window.addEventListener('click', stop);
    document
      .querySelector('[data-target]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }));
    window.removeEventListener('click', record, true);
    window.removeEventListener('click', stop);
    document.body.innerHTML = '';
    return result;
  }

  it('faqat oflayn, oddiy bosish va sayt ichidagi boshqa sahifa', () => {
    online = false;
    expect(check('<a href="/uz/cart"><span data-target>Savat</span></a>')).toBe(true);
    expect(check('<a data-target href="https://t.me/nafis_uz">Telegram</a>')).toBe(false);
    expect(check('<a data-target href="tel:+998901234567">Qo‘ng‘iroq</a>')).toBe(false);
    expect(check('<a data-target href="/uz/cart" target="_blank">Savat</a>')).toBe(false);
    expect(check('<a data-target href="/uz/cart" download>Savat</a>')).toBe(false);
    expect(check('<a data-target href="/uz/cart">Savat</a>', { ctrlKey: true })).toBe(false);
    expect(check('<a data-target href="/uz/cart">Savat</a>', { button: 1 })).toBe(false);
    expect(check('<a data-target href="#tavsif">Tavsif</a>')).toBe(false);
    expect(check('<button data-target type="button">Tugma</button>')).toBe(false);
    online = true;
    expect(check('<a data-target href="/uz/cart">Savat</a>')).toBe(false);
  });
});

/* ---------- Qayta urinishlar ro'yxati ---------- */

describe('retry ro‘yxati', () => {
  it('hammasi ishga tushadi, bittasi yiqilsa ham; o‘chirilgani chaqirilmaydi', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = vi.fn();
    const b = vi.fn(() => {
      throw new Error('boom');
    });
    const c = vi.fn();
    const offA = registerRetry(a);
    const offB = registerRetry(b);
    const offC = registerRetry(c);
    expect(pendingRetries()).toBe(3);
    offC();
    expect(retryAll()).toBe(2);
    expect(a).toHaveBeenCalledTimes(1);
    expect(c).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith('[retry]', expect.any(Error));
    offA();
    offB();
    expect(pendingRetries()).toBe(0);
  });
});

/* ---------- Sahifa xatosi (TC4) ---------- */

describe('ErrorState — API 500 / javob kelmadi', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('TC4: sarlavha, matn, «Qayta urinish» va «Bosh sahifaga»; darhol o‘qiladi, kod ko‘rinadi', () => {
    const retry = vi.fn();
    const error = Object.assign(new Error('500'), { digest: 'abc123' });
    render(wrap(<ErrorState error={error} retry={retry} />));
    expect(screen.getByRole('heading', { level: 1, name: 'Sahifani ochib boʻlmadi' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bosh sahifaga' })).toHaveAttribute('href', '/uz');
    expect(screen.getByText('Xato kodi: abc123')).toBeInTheDocument();
    expect(getToastState().assertive.map((item) => item.text)).toEqual(['Sahifani ochib boʻlmadi']);
    expect(console.error).toHaveBeenCalledWith(error);
  });

  it('«Qayta urinish» — retry() bir marta, javob kelguncha «Yuklanmoqda…» (qayta bosish e’tiborsiz)', () => {
    const retry = vi.fn();
    const first = new Error('500');
    const { rerender } = render(wrap(<ErrorState error={first} retry={retry} />));
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    const busy = screen.getByRole('button', { name: 'Yuklanmoqda…' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(busy);
    expect(retry).toHaveBeenCalledTimes(1);
    // Yana xato — yangi `error` obyekti: tugma qaytadi
    rerender(wrap(<ErrorState error={new Error('500')} retry={retry} />));
    expect(screen.getByRole('button', { name: 'Qayta urinish' })).not.toHaveAttribute('aria-busy');
  });

  it('javob umuman kelmasa — 15 s dan keyin tugma yana faol', () => {
    const retry = vi.fn();
    render(wrap(<ErrorState error={new Error('timeout')} retry={retry} />));
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    act(() => vi.advanceTimersByTime(15_000));
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(retry).toHaveBeenCalledTimes(2);
  });

  it('internet uzilgan — «Internet aloqasi yoʻq»; qaytganda sahifa o‘zi qayta urinadi', () => {
    const retry = vi.fn();
    render(
      wrap(
        <>
          <ErrorState error={new Error('fetch failed')} retry={retry} />
          <FeedbackLayer />
        </>,
      ),
    );
    setOnline(false);
    expect(screen.getByRole('heading', { level: 1, name: 'Internet aloqasi yoʻq' })).toBeInTheDocument();
    setOnline(true);
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Sahifani ochib boʻlmadi' })).toBeInTheDocument();
  });

  it('ru tarjima', () => {
    render(wrap(<ErrorState error={new Error('500')} retry={vi.fn()} />, 'ru'));
    expect(screen.getByRole('heading', { level: 1, name: 'Не удалось открыть страницу' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/ru');
  });

  it('(site)/error.tsx — sayt sarlavhasi joyida, kontent o‘rnida xato; [locale]/error.tsx — oddiy sarlavha bilan', () => {
    const retry = vi.fn();
    const { unmount } = render(wrap(<SiteError error={new Error('500')} retry={retry} />));
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1 }));
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(retry).toHaveBeenCalledTimes(1);
    unmount();
    render(wrap(<LocaleError error={new Error('layout')} retry={retry} />));
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Sahifani ochib boʻlmadi' })).toBeInTheDocument();
  });
});
