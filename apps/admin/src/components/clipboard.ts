/**
 * Matnni buferga nusxalash. `navigator.clipboard` ruxsat bermasa (http, eski Safari) — yashirin maydon orqali.
 * Bosish (click) ichida, birinchi `await` dan oldin chaqiring: Safari buferga faqat foydalanuvchi harakati
 * paytida yozishga ruxsat beradi.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }
}

export const COPY_FAILED = 'Nusxalab boʻlmadi — havolani belgilab, oʻzingiz nusxalang';
