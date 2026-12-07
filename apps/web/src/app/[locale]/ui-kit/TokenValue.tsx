'use client';

import { useSyncExternalStore } from 'react';

const noop = () => () => {};

/** Token qiymatini globals.css dan o'qib ko'rsatadi — sahifadagi raqam hech qachon tokendan farq qilmaydi. */
export function TokenValue({ name }: { name: string }) {
  const value = useSyncExternalStore(
    noop,
    () => getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim().toUpperCase(),
    () => '',
  );
  return <span className="font-mono text-caption text-muted">{value || ' '}</span>;
}
