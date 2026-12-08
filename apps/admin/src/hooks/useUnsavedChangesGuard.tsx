import { App } from 'antd';
import { useCallback, useEffect, useId } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router';
import { LEAVE_TEXT, setDirty } from './leave-guard';

export interface UnsavedChangesGuardOptions {
  /**
   * Qaysi o'tish to'xtatilsin. Standart — boshqa sahifaga (pathname o'zgarsa);
   * shu sahifadagi `?tab=ru` kabi o'zgarishlar to'xtatilmaydi.
   */
  shouldBlock?: BlockerFunction;
}

const pathChanged: BlockerFunction = ({ currentLocation, nextLocation }) =>
  currentLocation.pathname !== nextLocation.pathname;

/**
 * Saqlanmagan formadan chiqishda ogohlantirish:
 * - ilova ichidagi o'tish (menyu, orqaga tugmasi) — «Saqlanmagan oʻzgarishlar bor» oynasi;
 * - sahifani yangilash/yopish — brauzerning o'z ogohlantirishi;
 * - «Chiqish» (logout) — `confirmLeave()` orqali shu oyna.
 *
 * @example
 * const [form] = Form.useForm();
 * const dirty = Form.useWatch([], form) !== undefined && form.isFieldsTouched();
 * useUnsavedChangesGuard(dirty);
 */
export function useUnsavedChangesGuard(when: boolean, options: UnsavedChangesGuardOptions = {}) {
  const id = useId();
  const { modal } = App.useApp();
  const shouldBlock = options.shouldBlock ?? pathChanged;

  useEffect(() => {
    setDirty(id, when);
    return () => setDirty(id, false);
  }, [id, when]);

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

  const blocker = useBlocker(useCallback<BlockerFunction>((args) => when && shouldBlock(args), [when, shouldBlock]));

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    const dialog = modal.confirm({
      title: LEAVE_TEXT.title,
      content: LEAVE_TEXT.content,
      okText: LEAVE_TEXT.leave,
      cancelText: LEAVE_TEXT.stay,
      okButtonProps: { danger: true },
      onOk: () => blocker.proceed(),
      onCancel: () => blocker.reset(),
    });
    return () => dialog.destroy();
  }, [blocker, modal]);
}
