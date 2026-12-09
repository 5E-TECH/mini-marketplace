import { buildApiUrl } from '@/lib/api/client';

/**
 * Meta hodisalari: brauzerdagi Pixel (`fbq`, `components/meta/MetaPixel` yuklaydi) va server nusxasi
 * (`POST /track/meta`, Conversions API) bir xil `eventId` bilan yuboriladi — Meta ikkalasini bitta hodisa deb
 * hisoblaydi. Faqat shu sahifada Pixel yoqilgan bo'lsa (`metaEnabled`). Hech qachon xato tashlamaydi va sahifani
 * kuttirmaydi: statistika mijozning ishiga xalaqit bermasligi kerak.
 */

export type MetaBrowserEvent = 'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Contact';

export interface MetaEventData {
  /** Mahsulot ID'lari (katalog feed'idagi bilan bir xil) */
  contentIds?: (string | number)[];
  /** So'mda, butun son */
  value?: number;
  numItems?: number;
}

type Fbq = (command: 'track', event: string, params?: Record<string, unknown>, options?: { eventID: string }) => void;

declare global {
  interface Window {
    fbq?: Fbq;
    /** `MetaPixel` yuklovchisi qo'yadi: shu sahifada Pixel yoqilgan (ID — admin sozlamalaridan yoki `META_PIXEL_ID`) */
    nafisMeta?: { pixelId: string };
  }
}

/**
 * Shu sahifada Meta yoqilganmi. Yo'q (Pixel ID kiritilmagan, staging/lokal muhit) — na Pixel, na server nusxasi:
 * production Pixel'ga staging'dan hodisa ketmaydi. Reklama bloklovchi `fbevents.js` ni yoki `fbq` ni to'xtatsa ham
 * yoqilgan hisoblanadi — server nusxasi baribir yetadi.
 */
export function metaEnabled(): boolean {
  return typeof window !== 'undefined' && typeof window.nafisMeta?.pixelId === 'string';
}

/** API talabi: 8–100 belgi, lotin harflari, raqam, - yoki _ */
export function newEventId(): string {
  const crypto = globalThis.crypto;
  if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto?.getRandomValues === 'function') crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function readCookie(name: string): string | undefined {
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const item = part.trim();
    if (item.startsWith(prefix)) {
      try {
        return decodeURIComponent(item.slice(prefix.length)) || undefined;
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** Hodisani yuboradi va uning `eventId` sini qaytaradi (server render paytida yoki Meta o'chiq bo'lsa — null) */
export function trackMetaEvent(event: MetaBrowserEvent, data: MetaEventData = {}): string | null {
  if (!metaEnabled()) return null;
  const eventId = newEventId();
  const contentIds = data.contentIds?.map(String);

  try {
    const params: Record<string, unknown> = {};
    if (contentIds?.length) Object.assign(params, { content_ids: contentIds, content_type: 'product' });
    if (data.value !== undefined) Object.assign(params, { value: data.value, currency: 'UZS' });
    if (data.numItems !== undefined) params.num_items = data.numItems;
    window.fbq?.('track', event, params, { eventID: eventId });
  } catch {
    // Pixel xatosi sahifaga ta'sir qilmaydi
  }

  try {
    let fbclid: string | undefined;
    try {
      fbclid = new URL(window.location.href).searchParams.get('fbclid') ?? undefined;
    } catch {
      fbclid = undefined;
    }
    const body = {
      event,
      eventId,
      sourceUrl: window.location.href.slice(0, 2000),
      fbp: readCookie('_fbp'),
      fbc: readCookie('_fbc'),
      fbclid,
      ...(contentIds?.length ? { contentIds } : {}),
      ...(data.value !== undefined ? { value: data.value } : {}),
      ...(data.numItems !== undefined ? { numItems: data.numItems } : {}),
    };
    // keepalive: qo'ng'iroq yoki Telegram ochilib sahifadan chiqilsa ham so'rov yetib boradi
    void fetch(buildApiUrl('/track/meta'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // fetch yo'q (eski brauzer) — server nusxasi yuborilmaydi
  }
  return eventId;
}

/** Telefon yoki Telegram bosildi */
export function trackContact(): string | null {
  return trackMetaEvent('Contact');
}
