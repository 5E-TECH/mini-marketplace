import { App } from 'antd';
import { useEffect } from 'react';
import { LEAVE_CONFIRM, setLeaveConfirm } from './leave-guard';

/** `confirmLeave()` uchun Ant Design oynasini ulaydi (Ant `App` ichida bir marta qo'yiladi). */
export function LeaveConfirmHost() {
  const { modal } = App.useApp();
  useEffect(
    () =>
      setLeaveConfirm(
        () =>
          new Promise<boolean>((resolve) => {
            modal.confirm({
              ...LEAVE_CONFIRM,
              onOk: () => resolve(true),
              onCancel: () => resolve(false),
            });
          }),
      ),
    [modal],
  );
  return null;
}
