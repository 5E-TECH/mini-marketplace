import { useState } from 'react';
import type { AdminCategory } from '@/api/categories';
import { LayersIcon } from './icons';

interface CategoryThumbProps {
  icon: AdminCategory['icon'];
  /** 32 — daraxtda, 64 — tahrirlash panelida */
  size?: 32 | 64;
  /** Ekran o'quvchi uchun nom (`undefined` — bezak, o'qilmaydi) */
  label?: string;
}

/** Kategoriya rasmi yoki ikonkasi; yo'q bo'lsa (yoki yuklanmasa) — standart ikonka (karta C: «Ikonkasiz → standart») */
export function CategoryThumb({ icon, size = 32, label }: CategoryThumbProps) {
  const [broken, setBroken] = useState<string | null>(null);
  const url = icon && icon.url !== broken ? icon.url : null;
  return (
    <span
      className={`adm-cat-thumb adm-cat-thumb--${size}`}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {url ? (
        <img src={url} alt="" loading="lazy" onError={() => setBroken(url)} />
      ) : (
        <LayersIcon size={size === 64 ? 28 : 16} data-default-icon="" />
      )}
    </span>
  );
}
