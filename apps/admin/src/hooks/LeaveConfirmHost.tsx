import { App } from 'antd';
import { useEffect } from 'react';
import { LEAVE_TEXT, setLeaveConfirm } from './leave-guard';

/** `confirmLeave()` uchun Ant Design oynasini ulaydi (Ant `App` ichida bir marta qo'yiladi). */
export function LeaveConfirmHost() {
  const { modal } = App.useApp();
  useEffect(
    () =>
      setLeaveConfirm(
        () =>
          new Promise<boolean>((resolve) => {
            modal.confirm({
              title: LEAVE_TEXT.title,
              content: LEAVE_TEXT.content,
              okText: LEAVE_TEXT.leave,
              cancelText: LEAVE_TEXT.stay,
              okButtonProps: { danger: true },
              onOk: () => resolve(true),
              onCancel: () => resolve(false),
            });
          }),
      ),
    [modal],
  );
  return null;
}
