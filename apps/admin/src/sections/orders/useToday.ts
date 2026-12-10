import { useEffect, useState } from 'react';
import { tashkentDay } from './format';

/** Bugungi Toshkent kuni (`YYYY-MM-DD`) — «Bugun, 12:04» / «Kecha» yorliqlari uchun; yarim tunda o'zi yangilanadi */
export function useToday(): string {
  const [today, setToday] = useState(() => tashkentDay(new Date()));
  useEffect(() => {
    const timer = window.setInterval(() => setToday(tashkentDay(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return today;
}
