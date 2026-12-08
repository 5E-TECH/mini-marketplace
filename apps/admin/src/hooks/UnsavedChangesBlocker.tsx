import { App } from 'antd';
import { useEffect } from 'react';
import { useBlocker } from 'react-router';
import { LEAVE_TEXT, shouldBlockNavigation } from './leave-guard';

/**
 * Router'dagi yagona blocker (marshrutlar ildizida bir marta): saqlanmagan forma bo'lsa ilova ichidagi
 * o'tish (menyu, orqaga tugmasi) to'xtaydi va «Saqlanmagan oʻzgarishlar bor» oynasi chiqadi.
 */
export function UnsavedChangesBlocker() {
  const { modal } = App.useApp();
  const blocker = useBlocker(shouldBlockNavigation);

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

  return null;
}
