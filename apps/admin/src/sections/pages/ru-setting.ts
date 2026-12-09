import { useEffect, useState } from 'react';
import { isAbortError } from '@/api/client';
import { fetchSettings } from '@/api/settings';

/**
 * Sozlamalar → tillar: rus tili yoqilganmi (`/admin/settings` → `languages.ruEnabled`). `null` — hali nomaʼlum
 * (yuklanmoqda yoki xato). Sahifaning `languages.ru` i sozlamani hisobga olmaydi, shuning uchun alohida o'qiladi.
 */
export function useRuEnabled(): boolean | null {
  const [value, setValue] = useState<boolean | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchSettings(controller.signal).then(
      (settings) => setValue(settings.languages?.ruEnabled !== false),
      (reason: unknown) => {
        // Sozlama o'qilmasa — sahifa ma'lumotidan taxmin qilinadi (null)
        if (!isAbortError(reason)) setValue(null);
      },
    );
    return () => controller.abort();
  }, []);
  return value;
}
