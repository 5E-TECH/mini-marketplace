/** Class nomlarini birlashtiradi, bo'sh qiymatlarni tashlab yuboradi. */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
