import { App as AntApp, ConfigProvider } from 'antd';
import uzUZ from 'antd/locale/uz_UZ';
import dayjs from 'dayjs';
import 'dayjs/locale/uz-latn';
import { useMemo, useState, type ReactNode } from 'react';
import { LeaveConfirmHost } from '@/hooks/LeaveConfirmHost';
import { REDUCED_MOTION_QUERY, TOUCH_QUERY, useIsMobile, useMediaQuery } from '@/hooks/useMediaQuery';
import { adminTheme } from './theme';

dayjs.locale('uz-latn');

/** Ant Design: o'zbekcha matnlar, maket ranglari; `App` — message/modal hook'lari mavzu bilan. */
export function AppProviders({ children }: { children: ReactNode }) {
  const mobile = useIsMobile();
  const coarse = useMediaQuery(TOUCH_QUERY);
  // Bir marta o'qiladi: ish paytida o'zgarsa Ant Design butun daraxtni qayta quradi (forma ma'lumoti yo'qoladi)
  const [reducedMotion] = useState(() => window.matchMedia(REDUCED_MOTION_QUERY).matches);
  const touch = mobile || coarse;
  const theme = useMemo(() => adminTheme({ touch, reducedMotion }), [touch, reducedMotion]);
  return (
    <ConfigProvider locale={uzUZ} theme={theme}>
      <AntApp component={false}>
        <LeaveConfirmHost />
        {children}
      </AntApp>
    </ConfigProvider>
  );
}
