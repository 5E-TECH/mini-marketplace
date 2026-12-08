import { extendTailwindMerge } from 'tailwind-merge';

/**
 * globals.css dagi o'z nomli tokenlar. tailwind-merge ularni tanimasa, masalan `text-h1` ni rang deb
 * o'ylab `text-ink` bilan to'qnashtiradi yoki `rounded-md` va `rounded-card` ikkalasini ham qoldiradi.
 * Yangi token qo'shilsa — shu ro'yxatga ham qo'shiladi (cn.spec.ts tekshiradi).
 */
export const THEME_TOKENS = {
  text: ['h1', 'h2', 'h3', 'price', 'body', 'caption'],
  radius: ['btn', 'btn-sm', 'field', 'card', 'panel'],
  shadow: ['toast', 'float', 'segment', 'sheet', 'modal'],
  animate: ['shimmer', 'drawer-in'],
};

const merge = extendTailwindMerge({ extend: { theme: THEME_TOKENS } });

/**
 * Class nomlarini birlashtiradi, bo'sh qiymatlarni tashlab yuboradi. Bir xil xususiyatdagi
 * classlardan oxirgisi qoladi: `cn('rounded-md', 'rounded-card')` → `rounded-card`
 * (komponentga tashqaridan berilgan `className` asosiy uslubni haqiqatan almashtiradi).
 */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return merge(classes.filter(Boolean).join(' '));
}
