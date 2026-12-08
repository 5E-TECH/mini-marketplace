/**
 * Havolani buferga nusxalash (FE-09 TC4 va C).
 *
 * 1. `navigator.clipboard.writeText` — zamonaviy brauzerlar (faqat https yoki localhost).
 * 2. Ruxsat berilmasa yoki API yo'q bo'lsa (eski WebView, http) — maydondagi matn belgilanib `execCommand('copy')`.
 *    Maydon modal oyna ichida bo'lishi kerak: oyna ochiq paytda sahifaning qolgan qismi `inert` — u yerga qo'yilgan
 *    yashirin maydonni belgilab bo'lmaydi. Maydon berilmasa (oyna yopiq) — vaqtinchalik yashirin maydon.
 * 3. Bu ham ishlamasa — `false`: maydondagi havola belgilangan holda qoladi, mijoz o'zi nusxalaydi (C: «havola
 *    matni tanlab olinadi»).
 */
export async function copyText(text: string, field?: HTMLInputElement | null): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Ruxsat yo'q (Permissions-Policy, foydalanuvchi rad etgan) — eski usul
  }
  return field ? copyFromField(field) : copyWithHiddenField(text);
}

/** Maydondagi matnni belgilaydi (fokus bilan — Ctrl+C / uzoq bosish shu matnni oladi) */
export function selectField(field: HTMLInputElement) {
  field.focus({ preventScroll: true });
  field.select();
  // iOS Safari `select()` ni readonly maydonda e'tiborsiz qoldiradi
  field.setSelectionRange(0, field.value.length);
}

function execCopy(): boolean {
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

function copyFromField(field: HTMLInputElement): boolean {
  selectField(field);
  return execCopy();
}

function copyWithHiddenField(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.tabIndex = -1;
  // Ekranda ko'rinmaydi va sahifani surmaydi (iOS readonly maydonga fokusda kattalashtirmaydi — 16 px)
  Object.assign(area.style, { position: 'fixed', top: '0', left: '0', opacity: '0', fontSize: '16px' });
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.body.appendChild(area);
  area.focus({ preventScroll: true });
  area.select();
  area.setSelectionRange(0, text.length);
  const ok = execCopy();
  area.remove();
  previous?.focus({ preventScroll: true });
  return ok;
}
