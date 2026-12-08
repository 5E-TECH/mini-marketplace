/*
 * Bildirishnomalar navbati (SiteStates «Bildirishnomalar») — butun sayt uchun bitta. Komponentlar `showToast()` ni
 * chaqiradi, `<Toaster />` (FeedbackLayer ichida, ildiz layout'da) ularni pastda ustma-ust emas, qator qilib chizadi
 * va ekran o'quvchiga bitta live region orqali e'lon qiladi. Holat modul ichida — React kontekstisiz, istalgan
 * joydan (hodisa, effekt) chaqiriladi.
 */

export type ToastKind = 'success' | 'info' | 'error';
export type ToastIconName = 'check' | 'copy' | 'offline' | 'alert';
export type ToastAction = { label: string; href: string } | { label: string; onClick: () => void };

export interface ToastOptions {
  /** Bir xil `id` — yangisi eskisining o'rnini egallaydi (5 marta «Savatga qo'shish» = bitta bildirishnoma) */
  id?: string;
  kind?: ToastKind;
  title: string;
  /** Ikkinchi qator (masalan mahsulot nomi) */
  description?: string;
  icon?: ToastIconName;
  /** O'ngdagi tugma: havola («Savatga oʻtish») yoki harakat («Qayta urinish») */
  action?: ToastAction;
  /**
   * Necha ms da o'zi yopiladi; `null` — yopilmaydi. Standart: muvaffaqiyat/info — 4 s, xato — `null`. Harakatli
   * («Savatga oʻtish») bildirishnoma klaviaturadan chaqirilgan bo'lsa — `null` va «Yopish»: Tab bilan unga yetib
   * borguncha yopilib qolmasin (WCAG 2.2.1; u sahifa oxirida)
   */
  duration?: number | null;
  /** «Yopish» (×) tugmasi. Standart: xatoda bor, boshqalarida yo'q */
  dismissible?: boolean;
  /** `true` — e'lon qilinmaydi (bildirishnoma faqat ko'rinishda yangilanadi, masalan «Tekshirilmoqda…») */
  silent?: boolean;
  /**
   * `true` — bir xil matn 1 s ichida qayta kelsa ham o'qiladi: mijoz o'zi qayta urindi (oflayn xabaridagi «Qayta
   * urinish») va natijani eshitishi kerak. Standart: tez takror (5 marta «Savatga qo'shish») — bir marta.
   */
  repeat?: boolean;
}

export interface ToastItem {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
  icon: ToastIconName;
  action?: ToastAction;
  duration: number | null;
  dismissible: boolean;
}

export interface Announcement {
  key: number;
  text: string;
  /** Qo'shilgan payt (epoch ms) */
  at: number;
}

export interface ToastState {
  toasts: readonly ToastItem[];
  /** `role="status"` hududi — muvaffaqiyat va info */
  polite: readonly Announcement[];
  /** `role="alert"` hududi — xatolar (oflayn, sahifa xatosi) */
  assertive: readonly Announcement[];
}

/** SiteStates: «4 soniyadan soʻng oʻzi yopiladi» */
export const TOAST_DURATION = 4000;
/** Ekranda bir paytda shuncha bildirishnoma; ortig'i — eng eskisi (o'zi yopiladiganlardan) olib tashlanadi */
export const TOAST_LIMIT = 3;
/** E'lon matni live region'da shuncha turadi (keyin olib tashlanadi — sahifa oxirida eski matn qolmasin) */
export const ANNOUNCEMENT_MS = 7000;
/** Har hududda oxirgi shuncha e'lon (ketma-ket kelganlari bir-birini o'chirib yubormasin) */
const ANNOUNCEMENT_LIMIT = 3;
/** Bir xil matn shu oraliqda qayta kelsa (5 marta tez bosish) — bir marta o'qiladi */
const ANNOUNCEMENT_REPEAT_MS = 1000;

const EMPTY: ToastState = { toasts: [], polite: [], assertive: [] };
let state: ToastState = EMPTY;
const listeners = new Set<() => void>();
let nextId = 0;
let nextKey = 0;

interface Timer {
  /** Qolgan vaqt (ms) */
  remaining: number;
  /** Hisob boshlangan payt (to'xtatilgan bo'lsa — `null`) */
  startedAt: number | null;
  handle?: ReturnType<typeof setTimeout>;
}
const timers = new Map<string, Timer>();
/** Nima uchun to'xtatilgan: sichqoncha ustida, fokus ichida, sahifa yashirin */
const pauseReasons = new Set<string>();
/** Oxirgi e'lon (ikkala hududdan): oraliqda boshqa matn bo'lsa, takror bostirilmaydi (oflayn → onlayn → oflayn) */
let lastAnnouncement: { text: string; at: number } | null = null;
/** Bildirishnomalar qaysi sahifaniki (`FeedbackLayer` — til almashganda u qayta chiziladi, bu esa saqlanadi) */
let shownPath: string | null = null;
/** Oxirgi harakat klaviaturadanmi (`FeedbackLayer` kuzatadi: tugma bosish — `false`, klavish — `true`) */
let keyboardInput = false;

export function setKeyboardInput(value: boolean): void {
  keyboardInput = value;
}

function emit(next: ToastState) {
  state = next;
  for (const listener of listeners) listener();
}

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getToastState(): ToastState {
  return state;
}

export function getServerToastState(): ToastState {
  return EMPTY;
}

function runTimer(id: string, timer: Timer) {
  timer.startedAt = Date.now();
  timer.handle = setTimeout(() => dismissToast(id), timer.remaining);
}

function stopTimer(timer: Timer) {
  clearTimeout(timer.handle);
  if (timer.startedAt !== null) timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt));
  timer.startedAt = null;
}

function setTimer(id: string, duration: number | null) {
  const previous = timers.get(id);
  if (previous) clearTimeout(previous.handle);
  timers.delete(id);
  if (duration === null) return;
  const timer: Timer = { remaining: duration, startedAt: null };
  timers.set(id, timer);
  if (!pauseReasons.size) runTimer(id, timer);
}

function addAnnouncement(list: readonly Announcement[], text: string, repeat = false): readonly Announcement[] {
  const now = Date.now();
  const last = lastAnnouncement;
  if (!repeat && last && last.text === text && now - last.at < ANNOUNCEMENT_REPEAT_MS) return list;
  lastAnnouncement = { text, at: now };
  const key = ++nextKey;
  setTimeout(() => {
    const prune = (items: readonly Announcement[]) => items.filter((item) => item.key !== key);
    if (state.polite.some((item) => item.key === key) || state.assertive.some((item) => item.key === key))
      emit({ ...state, polite: prune(state.polite), assertive: prune(state.assertive) });
  }, ANNOUNCEMENT_MS);
  return [...list, { key, text, at: now }].slice(-ANNOUNCEMENT_LIMIT);
}

/**
 * Ekran o'quvchiga e'lon (bildirishnomasiz ham — masalan sahifa xatosi). Har chaqiruv — yangi tugun; faqat aynan
 * oldingi e'lon bilan bir xil matn 1 s ichida qayta kelsa — bir marta.
 */
export function announce(text: string, { assertive = false }: { assertive?: boolean } = {}): void {
  if (!text) return;
  emit(
    assertive
      ? { ...state, assertive: addAnnouncement(state.assertive, text) }
      : { ...state, polite: addAnnouncement(state.polite, text) },
  );
}

function announcementText(toast: ToastItem): string {
  return toast.description ? `${toast.title}. ${toast.description}` : toast.title;
}

/** Bildirishnoma chiqaradi va e'lon qiladi; `id` qaytaradi (yopish uchun) */
export function showToast(options: ToastOptions): string {
  const kind = options.kind ?? 'success';
  const id = options.id ?? `toast-${++nextId}`;
  const sticky =
    options.duration === undefined && (kind === 'error' || (keyboardInput && options.action !== undefined));
  const toast: ToastItem = {
    id,
    kind,
    title: options.title,
    description: options.description,
    icon: options.icon ?? (kind === 'error' ? 'alert' : kind === 'success' ? 'check' : 'copy'),
    action: options.action,
    duration: options.duration !== undefined ? options.duration : sticky ? null : TOAST_DURATION,
    dismissible: options.dismissible ?? (kind === 'error' || sticky),
  };

  let toasts: ToastItem[];
  if (state.toasts.some((item) => item.id === id)) {
    // O'sha joyida yangilanadi — qator sakramaydi, vaqt qaytadan boshlanadi
    toasts = state.toasts.map((item) => (item.id === id ? toast : item));
  } else {
    toasts = [...state.toasts, toast];
    while (toasts.length > TOAST_LIMIT) {
      // Yangi qo'shilgani hech qachon chiqarilmaydi (aks holda e'lon qilinib, ko'rinmay qolardi)
      const index = toasts.findIndex((item, position) => position < toasts.length - 1 && item.duration !== null);
      const [removed] = toasts.splice(index === -1 ? 0 : index, 1);
      if (removed) {
        clearTimeout(timers.get(removed.id)?.handle);
        timers.delete(removed.id);
      }
    }
  }
  setTimer(id, toast.duration);

  if (options.silent) {
    emit({ ...state, toasts });
    return id;
  }
  const text = announcementText(toast);
  emit(
    kind === 'error'
      ? { ...state, toasts, assertive: addAnnouncement(state.assertive, text, options.repeat) }
      : { ...state, toasts, polite: addAnnouncement(state.polite, text, options.repeat) },
  );
  return id;
}

export function dismissToast(id: string): void {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer.handle);
  timers.delete(id);
  if (!state.toasts.some((item) => item.id === id)) return;
  emit({ ...state, toasts: state.toasts.filter((item) => item.id !== id) });
}

/**
 * Vaqtni to'xtatadi (WCAG 2.2.1): sichqoncha ustida (`hover`), fokus ichida (`focus`), sahifa yashirin (`hidden`).
 * Hamma sabab yo'qolgach — qolgan vaqtdan davom etadi.
 */
export function pauseToasts(reason: string): void {
  const wasRunning = !pauseReasons.size;
  pauseReasons.add(reason);
  if (wasRunning) for (const timer of timers.values()) stopTimer(timer);
}

export function resumeToasts(reason: string): void {
  if (!pauseReasons.delete(reason) || pauseReasons.size) return;
  for (const [id, timer] of timers) runTimer(id, timer);
}

/**
 * Sahifa o'zgardi (boshqa sahifa yoki til): oldingisining bildirishnomalari (savat xatosi, «Savatga qoʻshildi» —
 * eski tilda, eski tildagi havola bilan) yopiladi, `keep` dagilardan (oflayn xabari) tashqari. Birinchi chaqiruv —
 * faqat eslab qoladi.
 */
export function enterPage(pathname: string, keep: ReadonlySet<string> = new Set()): void {
  const previous = shownPath;
  shownPath = pathname;
  if (previous === null || previous === pathname) return;
  for (const toast of state.toasts) if (!keep.has(toast.id)) dismissToast(toast.id);
}

/** Testlar uchun: navbat, vaqtlar va to'xtatish sabablari tozalanadi */
export function resetToasts(): void {
  for (const timer of timers.values()) clearTimeout(timer.handle);
  timers.clear();
  pauseReasons.clear();
  keyboardInput = false;
  lastAnnouncement = null;
  shownPath = null;
  emit(EMPTY);
}
