import { act, configure } from '@testing-library/react';
import { vi } from 'vitest';

/**
 * Soxta vaqtni surish va teskari sanoqni yangilash. Sanoq keyingi taymerni har qayta chizilgandan keyin qo'yadi,
 * shuning uchun bitta `act` ichida faqat bitta qadam bajariladi: avval vaqt suriladi, keyin yana bir soniya —
 * sanoq o'sha paytdagi `Date.now()` ni oladi.
 */
export function passSeconds(seconds: number) {
  if (seconds > 1) {
    act(() => {
      vi.advanceTimersByTime((seconds - 1) * 1000);
    });
  }
  act(() => {
    vi.advanceTimersByTime(1000);
  });
}

/**
 * Kutish chegarasi (`findBy…`, `waitFor`) — sahifalar `lazy` yuklanadi, band mashinada 1 s yetmaydi.
 * Shu faylning o'zida chaqiriladi (vitest har test faylini alohida modul muhitida ishlatadi).
 */
export function relaxAsyncTimeout(ms = 5000) {
  configure({ asyncUtilTimeout: ms });
}
