import { notFound } from 'next/navigation';

/** Til ichidagi noma'lum yo'l (/uz/yoq-sahifa, /uz/en) — 404 sahifasi chiqadi. */
export default function CatchAll() {
  notFound();
}
