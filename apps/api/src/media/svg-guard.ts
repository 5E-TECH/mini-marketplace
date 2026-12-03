/**
 * SVG ichida brauzerda ishga tushadigan yoki tashqariga murojaat qiladigan narsa bo'lsa — sababi.
 * Bunday SVG qabul qilinmaydi; xavfsizi esa PNG ga aylantiriladi (asl SVG saqlanmaydi).
 */
const RULES: [RegExp, string][] = [
  [/<script[\s/>]/i, 'skript'],
  [/\son[a-z]+\s*=/i, 'hodisa ishlovchisi (onload, onclick…)'],
  [/javascript\s*:/i, 'javascript: havola'],
  [/<foreignObject[\s/>]/i, 'foreignObject (HTML qo‘shimchasi)'],
  [/<(?:iframe|embed|object)[\s/>]/i, 'ichki sahifa'],
  [/<!ENTITY/i, 'XML ENTITY'],
  [/(?:href|src)\s*=\s*["']\s*(?:https?:|file:|ftp:|\/\/|data:(?!image\/(?:png|jpe?g|webp|gif)))/i, 'tashqi havola'],
  [/@import|url\(\s*["']?\s*(?:https?:|file:|\/\/)/i, 'tashqi uslub yoki havola'],
];

export function unsafeSvgReason(svg: string): string | null {
  for (const [pattern, reason] of RULES) if (pattern.test(svg)) return reason;
  return null;
}

/** Matn SVG hujjatimi (XML sarlavhasi, izoh va bo'sh joylardan keyin `<svg`) */
export function looksLikeSvg(head: string): boolean {
  const text = head.replace(/^﻿/, '').trimStart();
  if (!text.startsWith('<')) return false;
  return /^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i.test(text);
}
