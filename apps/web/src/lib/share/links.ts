/**
 * Mahsulotni ulashish (FE-09): messenjer havolalari va ko'rinadigan manzil. Sof funksiyalar — server ham, brauzer ham.
 *
 * Havolalar oddiy `<a target="_blank">` bo'lib chiziladi: telefonda Telegram/WhatsApp ilovasi o'zi ochiladi, desktopda
 * yangi oynada veb-versiyasi. Xabarda mahsulot nomi va havolasi (TC5); havola — kanonik manzil (utm'siz, `productUrl`).
 */

export interface ShareTarget {
  /** To'liq havola: `https://tarvuz.uz/uz/product/paxta-futbolka` */
  url: string;
  /** Xabar matni — mahsulot nomi */
  text: string;
}

/** Telegram: chat tanlash oynasi, havola va matn tayyor (core.telegram.org/widgets/share) */
export function telegramShareHref({ url, text }: ShareTarget): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}

/** WhatsApp: matn va havola bitta xabarda (faq.whatsapp.com — «wa.me/?text=») */
export function whatsappShareHref({ url, text }: ShareTarget): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
}

/** Facebook: havolaning o'zi (sarlavha, rasm va narxni Facebook sahifaning OG teglaridan oladi) */
export function facebookShareHref(url: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}

/** Havola ko'rinishidagi sayt nomi: «tarvuz.uz» (noto'g'ri manzil — bo'sh) */
export function urlHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/** QR rasm fayli nomi: «tarvuz-market-paxta-futbolka-qr.png» (slug'da faqat xavfsiz belgilar qoladi) */
export function qrFileName(slug: string, extension: 'png' | 'svg' = 'png'): string {
  const safe = slug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `tarvuz-market-${safe || 'mahsulot'}-qr.${extension}`;
}

interface PreviewSource {
  /** og:image 1200×630 (siqilguncha null) */
  ogImage: { url: string } | null;
  /** Mahsulotning birinchi rasmi */
  photo: { url: string; sources: { type: string; srcset: string }[] } | null;
}

/**
 * «Havola shunday ko'rinadi» kartasidagi rasm: messenjer ko'rsatadigani — og:image. U hali yo'q bo'lsa — birinchi
 * rasmning WebP varianti (≥ 800 px, oyna 2x ekranda ham xira emas), variantlar yo'q bo'lsa — asl fayl.
 */
export function sharePreviewImage({ ogImage, photo }: PreviewSource): string | null {
  if (ogImage) return ogImage.url;
  if (!photo) return null;
  const preferred = photo.sources.find((source) => source.type === 'image/webp') ?? photo.sources[0];
  const candidates = (preferred?.srcset.split(',') ?? [])
    .map((candidate) => {
      const [url, descriptor] = candidate.trim().split(/\s+/);
      return { url, width: Number.parseInt(descriptor ?? '', 10) };
    })
    .filter((item): item is { url: string; width: number } => Boolean(item.url) && Number.isFinite(item.width))
    .sort((a, b) => a.width - b.width);
  return (candidates.find((item) => item.width >= 800) ?? candidates.at(-1))?.url ?? photo.url;
}
