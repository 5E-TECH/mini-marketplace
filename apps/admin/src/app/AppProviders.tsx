import { App as AntApp, ConfigProvider } from 'antd';
import uzUZ from 'antd/locale/uz_UZ';
import dayjs from 'dayjs';
import 'dayjs/locale/uz-latn';
import { useMemo, type ReactNode } from 'react';
import { LeaveConfirmHost } from '@/hooks/LeaveConfirmHost';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { adminTheme } from './theme';

dayjs.locale('uz-latn');

/** Ant Design: o'zbekcha matnlar, maket ranglari; `App` — message/modal hook'lari mavzu bilan. */
export function AppProviders({ children }: { children: ReactNode }) {
  const mobile = useIsMobile();
  const theme = useMemo(() => adminTheme(mobile), [mobile]);
  return (
    <ConfigProvider locale={uzUZ} theme={theme}>
      <AntApp component={false}>
        <LeaveConfirmHost />
        {children}
      </AntApp>
    </ConfigProvider>
  );
}
