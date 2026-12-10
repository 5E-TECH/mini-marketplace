import { ConfigProvider } from 'antd';
import type { ReactNode } from 'react';

/**
 * Testlarda antd tugmasining «to'lqin» effekti (Wave) o'chiq. U tugma bosilganda RTL'dan tashqarida alohida React daraxti
 * ochadi va o'zini animatsiya kadrlari bilan yangilaydi — `cleanup()` uni yopmaydi. Elementlar o'lchami soxtalashtirilgan
 * testlarda (`getBoundingClientRect` spy) effekt haqiqatan chiziladi va fayl tugagach (jsdom yopilgach) ham yangilanib
 * «window is not defined» bilan yiqilardi — testlar o'tsa ham CI qizil edi. Ichki ConfigProvider'lar bu sozlamani meros oladi.
 */
export function NoWave({ children }: { children: ReactNode }) {
  return <ConfigProvider wave={{ disabled: true }}>{children}</ConfigProvider>;
}
