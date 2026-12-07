'use client';

import type { AnchorHTMLAttributes } from 'react';
import { trackContact } from '@/lib/meta/track';

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

/**
 * Telefon yoki Telegram havolasi: bosilganda Meta «Contact» hodisasi yuboriladi (Pixel + server nusxasi).
 * Tashqi havola (t.me) yangi oynada ochiladi, sayt yopilmaydi.
 */
export function ContactLink({ onClick, href, target, rel, children, ...props }: Props) {
  const external = /^https?:\/\//.test(href);
  return (
    <a
      {...props}
      href={href}
      target={target ?? (external ? '_blank' : undefined)}
      rel={rel ?? (external ? 'noopener noreferrer' : undefined)}
      onClick={(event) => {
        trackContact();
        onClick?.(event);
      }}
    >
      {children}
    </a>
  );
}
