import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError, isAbortError, isUnavailable } from '@/api/client';
import { saveProductDraft } from '@/api/products';
import type { Admin } from '@/api/types';
import { draftToJson, localDraftKey, makeDraft, removeLocalDraft, writeLocalDraft } from './drafts';
import type { ProductFormValues } from './values';

/** Qurilmaga yozish — tez (har o'zgarishdan keyin), serverga — yozish to'xtagach */
const LOCAL_DELAY_MS = 400;
const SERVER_DELAY_MS = 2_500;

export type AutosaveStatus =
  | { kind: 'idle' }
  | { kind: 'saving' }
  /** `taken` — serverdagi qoralama boshqa adminniki: o'zgarishlar faqat shu qurilmada */
  | { kind: 'saved'; at: string; where: 'server' | 'local'; taken?: boolean }
  /** Server bilan aloqa yo'q — o'zgarishlar shu qurilmada */
  | { kind: 'offline'; at: string }
  | { kind: 'failed'; message: string };

interface AutosaveOptions {
  productId: number | null;
  /** Qaysi versiya ustida tahrirlanmoqda */
  version: number | null;
  admin: Admin;
  values: ProductFormValues;
  /** Tahrirlash boshlangan (oxirgi saqlangan) holat — qoralamada ham saqlanadi */
  base: ProductFormValues;
  /** Saqlanmagan o'zgarish bor — faqat shunda yoziladi */
  dirty: boolean;
  /** Serverga yozishni to'xtatib turish (saqlanayotganda); qurilmaga baribir yoziladi */
  paused?: boolean;
  /**
   * Serverdagi qoralama joyi (mahsulotda bitta) boshqa adminniki yoki u hozir tahrirlayapti: serverga yozilmaydi va
   * u yerdagi qoralama o'chirilmaydi — o'zgarishlar faqat shu qurilmada
   */
  serverTaken?: boolean;
}

const IDLE: AutosaveStatus = { kind: 'idle' };

/**
 * Avtosaqlash (TC9, C: internet uzilsa yozilgani yo'qolmaydi): har o'zgarish shu qurilmaga (localStorage), mavjud
 * mahsulot — serverga ham (`PUT …/draft`, saytga chiqmaydi). Serverda qoralama joyi bitta: u boshqa adminniki bo'lsa,
 * ustidan yozilmaydi (`serverTaken`). Sahifa yopilayotganda (pagehide) darhol yoziladi.
 * «Saqlash» muvaffaqiyatli bo'lgach `clear()`: qurilmadagi nusxa o'chadi (serverdagini API o'zi tozalaydi).
 * O'zgarishlar qaytarilib forma saqlangan holatga qaytsa — yozilgan qoralamalar ham o'chiriladi (keyin ochilganda
 * eski o'zgarish «tiklanmasin»).
 */
export function useAutosave({
  productId,
  version,
  admin,
  values,
  base,
  dirty,
  paused = false,
  serverTaken = false,
}: AutosaveOptions) {
  const [status, setStatus] = useState<AutosaveStatus>(IDLE);
  const key = localDraftKey(productId, admin.id);
  // Qurilmaga saqlash paytida ham yoziladi (so'rov osilib qolsa ham oxirgi harflar yo'qolmasin), serverga — yo'q
  const snapshot = dirty ? JSON.stringify(values) : null;
  const sent = useRef<string | null>(null);
  /** `clear()` dagi qiymatlar: aynan shular qayta yozilmaydi (taymer yoki sahifadan chiqish `clear` dan keyin ham ishlashi mumkin) */
  const cleared = useRef<string | null>(null);
  /** Shu ochilishda yozilgan qoralamalar — forma saqlangan holatga qaytsa o'chiriladi */
  const wrote = useRef({ local: false, server: false });
  const localTimer = useRef<number | undefined>(undefined);
  const inFlight = useRef<AbortController | null>(null);
  // Taymer va hodisalar oxirgi qiymatni o'qisin (effektlar qayta ulanmasin)
  const latest = useRef({ productId, version, admin, values, base, key, snapshot, serverTaken });
  useLayoutEffect(() => {
    latest.current = { productId, version, admin, values, base, key, snapshot, serverTaken };
  });

  /** Qurilmaga yozish: vaqti; yozib bo'lmadi (xotira to'la yoki yopiq) — `null`; yoziladigan yangi narsa yo'q — `undefined` */
  const writeLocal = useCallback((): string | null | undefined => {
    const current = latest.current;
    const text = JSON.stringify(current.values);
    if (text === cleared.current) return undefined;
    // `clear()` dan keyin boshqa qiymat yozildi — keyin shu holatga qaytilsa ham yozilsin
    cleared.current = null;
    const draft = makeDraft(current.values, current.base, current.admin, current.version);
    if (!writeLocalDraft(current.key, draft)) return null;
    wrote.current.local = true;
    if (current.productId === null || current.serverTaken) {
      setStatus({ kind: 'saved', at: draft.meta.savedAt, where: 'local', taken: current.productId !== null });
    }
    return draft.meta.savedAt;
  }, []);

  const sendServer = useCallback(
    async (text: string) => {
      const current = latest.current;
      if (current.productId === null || current.serverTaken || text === cleared.current) return;
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      setStatus({ kind: 'saving' });
      try {
        const draft = makeDraft(current.values, current.base, current.admin, current.version);
        const { draftSavedAt } = await saveProductDraft(current.productId, draftToJson(draft), controller.signal);
        if (controller.signal.aborted) return;
        sent.current = text;
        wrote.current.server = true;
        setStatus({ kind: 'saved', at: draftSavedAt, where: 'server' });
      } catch (error) {
        if (isAbortError(error) || controller.signal.aborted) return;
        if (isUnavailable(error)) {
          const at = writeLocal();
          setStatus(
            at === null
              ? { kind: 'failed', message: 'Internet yoʻq va shu qurilmada ham saqlab boʻlmadi — sahifani yopmang' }
              : { kind: 'offline', at: at ?? new Date().toISOString() },
          );
        } else {
          setStatus({
            kind: 'failed',
            message: error instanceof ApiError && error.status === 404 ? 'Mahsulot oʻchirilgan' : 'Avtosaqlanmadi',
          });
        }
      } finally {
        if (inFlight.current === controller) inFlight.current = null;
      }
    },
    [writeLocal],
  );

  useEffect(() => {
    if (snapshot === null) return;
    const timer = window.setTimeout(writeLocal, LOCAL_DELAY_MS);
    localTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [snapshot, writeLocal]);

  useEffect(() => {
    if (snapshot === null || paused || serverTaken || productId === null || snapshot === sent.current) return;
    const timer = window.setTimeout(() => void sendServer(snapshot), SERVER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [snapshot, paused, serverTaken, productId, sendServer]);

  // O'zgarishlar qaytarildi (forma saqlangan holatda) — shu ochilishda yozilgan qoralamalar ham kerak emas
  useEffect(() => {
    if (dirty) return;
    const { local, server } = wrote.current;
    if (!local && !server) return;
    wrote.current = { local: false, server: false };
    const current = latest.current;
    if (local) removeLocalDraft(current.key);
    if (server && current.productId !== null && !current.serverTaken) {
      inFlight.current?.abort();
      sent.current = null;
      void saveProductDraft(current.productId, {}).catch(() => undefined);
    }
  }, [dirty]);

  // Brauzer yopilayotgan yoki boshqa ilovaga o'tilgan payt — kechiktirmasdan qurilmaga (oxirgi harflar ham)
  useEffect(() => {
    const flush = () => {
      if (latest.current.snapshot !== null) writeLocal();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [writeLocal]);

  // Sahifadan chiqilganda (yoki sessiya tugab kirish sahifasiga o'tilganda) — oxirgi harflar ham qurilmada qolsin
  useEffect(
    () => () => {
      inFlight.current?.abort();
      if (latest.current.snapshot !== null) writeLocal();
    },
    [writeLocal],
  );

  /**
   * Saqlandi (yoki qoralama bekor qilindi): qurilmadagi nusxa o'chadi, yuborilayotgan avtosaqlash to'xtaydi.
   * `savedValues` — aynan saqlangan qiymatlar: saqlash paytida yozilganlari (ular boshqacha) keyin yoziladi.
   */
  const clear = useCallback((savedValues?: ProductFormValues) => {
    inFlight.current?.abort();
    inFlight.current = null;
    window.clearTimeout(localTimer.current);
    sent.current = null;
    wrote.current = { local: false, server: false };
    cleared.current = JSON.stringify(savedValues ?? latest.current.values);
    removeLocalDraft(latest.current.key);
    setStatus(IDLE);
  }, []);

  /** Darhol qurilmaga yozish; `false` — yozib bo'lmadi (xotira to'la yoki brauzer ruxsat bermaydi) */
  const saveLocalNow = useCallback(() => writeLocal() !== null, [writeLocal]);

  return { status: dirty ? status : IDLE, clear, saveLocalNow };
}
