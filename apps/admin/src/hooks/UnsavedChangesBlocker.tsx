import { App } from 'antd';
import { useEffect } from 'react';
import { useBlocker } from 'react-router';
import { LEAVE_CONFIRM, leaveConfirmed, shouldBlockNavigation } from './leave-guard';

/**
 * Router'dagi yagona blocker (marshrutlar ildizida bir marta): saqlanmagan forma bo'lsa ilova ichidagi
 * o'tish (menyu, orqaga tugmasi) to'xtaydi va «Saqlanmagan oʻzgarishlar bor» oynasi chiqadi.
 */
export function UnsavedChangesBlocker() {
  const { modal } = App.useApp();
  const blocker = useBlocker(shouldBlockNavigation);

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    // Oyna yopilgach fokus: «Qolish» — bosilgan havolaga qaytadi; «Chiqish» — yangi sahifada qoladi
    // (antd odatda havolaga qaytarardi va asosiy qismga ko'chgan fokusni menyuga olib ketardi)
    const active = document.activeElement;
    const trigger = active instanceof HTMLElement && active !== document.body ? active : null;
    let proceeded = false;
    const dialog = modal.confirm({
      ...LEAVE_CONFIRM,
      focusable: { ...LEAVE_CONFIRM.focusable, focusTriggerAfterClose: false },
      onOk: () => {
        proceeded = true;
        leaveConfirmed();
        blocker.proceed();
      },
      onCancel: () => blocker.reset(),
      afterClose: () => {
        if (!proceeded) {
          if (trigger?.isConnected) trigger.focus({ preventScroll: true });
          return;
        }
        const main = document.getElementById('main');
        if (main && !main.contains(document.activeElement)) main.focus({ preventScroll: true });
      },
    });
    return () => dialog.destroy();
  }, [blocker, modal]);

  return null;
}
