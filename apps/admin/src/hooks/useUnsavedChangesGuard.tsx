import { useCallback, useEffect, useId, useRef } from 'react';
import type { BlockerFunction } from 'react-router';
import { onLeaveConfirmed, pathChanged, setDirty } from './leave-guard';

/** `allowLeave` dan keyin o'tish bo'lmasa, himoya shuncha vaqtdan keyin qaytadi */
const RELEASE_MS = 1_000;

export interface UnsavedChangesGuardOptions {
  /**
   * Qaysi o'tish to'xtatilsin. Standart — boshqa sahifaga (pathname o'zgarsa);
   * shu sahifadagi `?tab=ru` kabi o'zgarishlar to'xtatilmaydi.
   */
  shouldBlock?: BlockerFunction;
  /**
   * Admin «Chiqish» ni tanladi (o'tish oynasi yoki logout) — himoya yoqiq paytda chaqiriladi. Sahifa yangi sahifa
   * chizilguncha bir lahza ochiq turishi mumkin: kutib turgan saqlash (masalan, rasm yuklanishini kutayotgan) shu yerda
   * bekor qilinsin, aks holda admin rad etgan ma'lumot orqadan saqlanib ketadi.
   */
  onLeave?(): void;
}

export interface UnsavedChangesGuard {
  /**
   * Saqlandi — keyingi o'tish to'xtatilmasin. `navigate()` (yoki `navigate(-1)`) dan darhol oldin chaqiriladi:
   * `form.resetFields()` yoki `setSaved(true)` himoyani faqat keyingi chizishda o'chiradi, `navigate()` esa
   * shu zahoti tekshiradi. O'tish bo'lmasa (sahifada qolinsa), forma hali o'zgargan bo'lsa himoya qaytadi.
   */
  allowLeave(): void;
}

/**
 * Saqlanmagan formadan chiqishda ogohlantirish:
 * - ilova ichidagi o'tish (menyu, orqaga tugmasi) — «Saqlanmagan oʻzgarishlar bor» oynasi (`UnsavedChangesBlocker`);
 * - sahifani yangilash/yopish — brauzerning o'z ogohlantirishi;
 * - «Chiqish» (logout) — `confirmLeave()` orqali shu oyna.
 * Bir sahifada bir nechta forma (masalan ro'yxat va ochiladigan panel) bo'lsa ham ishlaydi.
 *
 * @example
 * const [form] = Form.useForm();
 * const values = Form.useWatch([], form);
 * const { allowLeave } = useUnsavedChangesGuard(values !== undefined && form.isFieldsTouched());
 * const onFinish = async (data) => {
 *   await api.post('/admin/products', data);
 *   allowLeave();
 *   navigate('/products');
 * };
 */
export function useUnsavedChangesGuard(when: boolean, options: UnsavedChangesGuardOptions = {}): UnsavedChangesGuard {
  const id = useId();
  const shouldBlock = options.shouldBlock ?? pathChanged;
  // Hozir yoqilgan himoya (forma o'zgargan va sahifa ochiq) — `allowLeave` dan keyin qaytarish uchun
  const active = useRef<BlockerFunction | null>(null);
  // `allowLeave` dan keyin himoya o'chiq turgan payt: qaytarishni bekor qilish funksiyasi
  const released = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!when) return;
    active.current = shouldBlock;
    if (!released.current) setDirty(id, true, shouldBlock);
    return () => {
      active.current = null;
      setDirty(id, false);
    };
  }, [id, when, shouldBlock]);

  useEffect(() => () => released.current?.(), []);

  const onLeave = useRef(options.onLeave);
  useEffect(() => {
    onLeave.current = options.onLeave;
  });
  useEffect(() => {
    if (!when) return;
    return onLeaveConfirmed(() => onLeave.current?.());
  }, [when]);

  const allowLeave = useCallback(() => {
    released.current?.();
    setDirty(id, false);
    // `navigate('/…')` blocker'ni shu zahoti tekshiradi, «orqaga» (`navigate(-1)`) esa brauzer `popstate` berganda
    // (bir necha ms keyin). Himoya shundan keyin qaytadi; o'tish bo'lmasa — RELEASE_MS dan keyin.
    const timer = window.setTimeout(rearm, RELEASE_MS);
    const onPopState = () => window.setTimeout(rearm, 0);
    window.addEventListener('popstate', onPopState);
    function cancel() {
      window.clearTimeout(timer);
      window.removeEventListener('popstate', onPopState);
      released.current = null;
    }
    function rearm() {
      if (released.current !== cancel) return;
      cancel();
      if (active.current) setDirty(id, true, active.current);
    }
    released.current = cancel;
  }, [id]);

  useEffect(() => {
    if (!when) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // `allowLeave()` dan keyin: `navigate(-1)` ilovadan chiqib ketsa ham (sahifa havola bilan ochilgan) so'ralmaydi
      if (released.current) return;
      event.preventDefault();
      // Eski brauzerlar (Safari 15) uchun
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [when]);

  return { allowLeave };
}
