import { useCallback, useRef, useState } from 'react';

/**
 * Bir vaqtda bitta so'rov: tugmani ketma-ket 3 marta bosish yoki Enter + bosish — bitta so'rov (C).
 * Holat (`pending`) qayta chizilguncha kutmaydi: tekshiruv `ref` orqali, birinchi chaqiruvdayoq yopiladi.
 */
export function useSingleFlight() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);

  const run = useCallback(async (task: () => Promise<void>): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      await task();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);

  return { run, pending };
}
