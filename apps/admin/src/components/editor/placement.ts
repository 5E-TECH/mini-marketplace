export type MenuPlacement = 'bottomLeft' | 'topLeft';

/**
 * Menyu tugma ostiga sig'adimi. Telefonda klaviatura ochiq bo'lsa ko'rinadigan joy — `visualViewport` (antd/rc-trigger
 * esa sahifa balandligi bilan hisoblaydi — klaviatura ortidagi joy ham kiradi, menyu klaviatura ostida qoladi).
 * Pastda joy yetmasa va tepada ko'proq bo'lsa — tepaga ochiladi.
 */
export function menuPlacement(trigger: Element | null, menuHeight: number): MenuPlacement {
  if (!trigger) return 'bottomLeft';
  const rect = trigger.getBoundingClientRect();
  const viewport = window.visualViewport;
  const top = viewport ? viewport.offsetTop : 0;
  const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
  const below = bottom - rect.bottom;
  const above = rect.top - top;
  return below < menuHeight && above > below ? 'topLeft' : 'bottomLeft';
}
