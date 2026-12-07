'use client';

import { useSyncExternalStore } from 'react';

const noop = () => () => {};

/** Yig'ilgan CSS oq rangni 3 belgiga qisqartiradi; maketdagidek 6 belgili, katta harf bilan ko'rsatiladi */
export function expandHex(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/^#([0-9A-F])([0-9A-F])([0-9A-F])$/, '#$1$1$2$2$3$3');
}

/** Token qiymatini globals.css dan o'qib ko'rsatadi — sahifadagi raqam hech qachon tokendan farq qilmaydi. */
export function TokenValue({ name }: { name: string }) {
  const value = useSyncExternalStore(
    noop,
    () => expandHex(getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`)),
    () => '',
  );
  return <span className="font-mono text-caption text-muted">{value || ' '}</span>;
}
