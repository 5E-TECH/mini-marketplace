import { useEffect, useId } from 'react';
import type { BlockerFunction } from 'react-router';
import { pathChanged, setDirty } from './leave-guard';

export interface UnsavedChangesGuardOptions {
  /**
   * Qaysi o'tish to'xtatilsin. Standart — boshqa sahifaga (pathname o'zgarsa);
   * shu sahifadagi `?tab=ru` kabi o'zgarishlar to'xtatilmaydi.
   */
  shouldBlock?: BlockerFunction;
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
 * useUnsavedChangesGuard(values !== undefined && form.isFieldsTouched());
 */
export function useUnsavedChangesGuard(when: boolean, options: UnsavedChangesGuardOptions = {}) {
  const id = useId();
  const shouldBlock = options.shouldBlock ?? pathChanged;

  useEffect(() => {
    if (!when) return;
    setDirty(id, true, shouldBlock);
    return () => setDirty(id, false);
  }, [id, when, shouldBlock]);

  useEffect(() => {
    if (!when) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Eski brauzerlar (Safari 15) uchun
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [when]);
}
