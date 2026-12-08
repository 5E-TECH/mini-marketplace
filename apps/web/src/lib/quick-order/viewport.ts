/**
 * Telefon klaviaturasi ochilganda oyna ko'rinadigan qismga sig'ishi uchun (FE-09 S: «oyna klaviatura bilan ustma-ust
 * tushmaydi»).
 *
 * Chrome (Android, 108+) va iOS Safari klaviatura ochilganda faqat ko'rinadigan qismni (`visualViewport`)
 * kichraytiradi — `position: fixed` oyna esa butun ekranga (layout viewport) bog'langan: pastki oyna klaviatura ostida
 * qoladi. Oyna o'z to'rtburchagi bilan ko'rinadigan qism orasidagi farqni ichki chekinish (`padding`) qilib oladi —
 * pastki oyna klaviaturaning ustida turadi, sig'masa ichida suriladi.
 */

export interface Insets {
  top: number;
  bottom: number;
}

export const NO_INSETS: Insets = { top: 0, bottom: 0 };

interface VisualViewportLike {
  offsetTop: number;
  height: number;
  scale: number;
}

/**
 * `rect` — oyna (butun ekran) to'rtburchagi, `viewport` — `window.visualViewport`. Ikkalasi ham layout viewport
 * koordinatalarida. Barmoq bilan kattalashtirilgan (`scale` > 1) holatda — chekinish yo'q: mijoz o'zi suradi.
 */
export function visibleInsets(rect: { top: number; bottom: number }, viewport: VisualViewportLike | null): Insets {
  if (!viewport || Math.abs(viewport.scale - 1) > 0.01) return NO_INSETS;
  const visibleTop = viewport.offsetTop;
  const visibleBottom = viewport.offsetTop + viewport.height;
  return {
    top: Math.max(0, Math.round(visibleTop - rect.top)),
    bottom: Math.max(0, Math.round(rect.bottom - visibleBottom)),
  };
}
