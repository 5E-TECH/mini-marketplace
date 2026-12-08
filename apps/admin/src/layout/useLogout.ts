import { App } from 'antd';
import { useCallback, useState } from 'react';
import { errorMessage } from '@/api/client';
import { useSession } from '@/auth/session';
import { confirmLeave } from '@/hooks/leave-guard';

/** «Chiqish»: saqlanmagan forma bo'lsa avval so'raydi, xatoda xabar chiqaradi. */
export function useLogout() {
  const { logout } = useSession();
  const { message } = App.useApp();
  const [pending, setPending] = useState(false);

  const run = useCallback(async () => {
    if (pending) return;
    if (!(await confirmLeave())) return;
    setPending(true);
    try {
      await logout();
    } catch (error) {
      setPending(false);
      void message.error(`Chiqib boʻlmadi. ${errorMessage(error)}`);
    }
  }, [logout, message, pending]);

  return { logout: run, pending };
}
