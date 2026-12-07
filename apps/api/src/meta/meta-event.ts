import sdk, { type ServerEvent } from 'facebook-nodejs-business-sdk';
import { metaContentId } from '../feeds/meta-feed.js';

/**
 * Conversions API hodisalari (META-03). Shaxsiy ma'lumot (telefon, ism, mamlakat) SDK'da SHA-256 bilan
 * hashlanadi — Meta'ga ochiq ketmaydi. Pixel bilan bir xil `event_id` — Meta ikkalasini bitta hodisa deb biladi.
 */

/** Brauzerdan keladigan hodisalar (Purchase — faqat serverdan, buyurtma yaratilganda) */
export const BROWSER_EVENTS = ['PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'Contact'] as const;
export type BrowserEventName = (typeof BROWSER_EVENTS)[number];

/** `_fbp` / `_fbc` cookie ko'rinishi: fb.1.<vaqt ms>.<qiymat> */
const BROWSER_ID = /^fb\.[0-9]\.\d{10,13}\.[\w.-]{1,400}$/;

export function cleanBrowserId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return BROWSER_ID.test(trimmed) ? trimmed : undefined;
}

/** Reklama bosilgandagi `fbclid` → `fbc` (Meta qoidasi: fb.1.<birinchi ko'rilgan vaqt, ms>.<fbclid>) */
export function fbcFromClick(fbclid: string | null | undefined, seenAt: Date): string | undefined {
  if (!fbclid || !/^[\w-]{10,500}$/.test(fbclid)) return undefined;
  return `fb.1.${seenAt.getTime()}.${fbclid}`;
}

/** Telefon Meta ko'rinishida: faqat raqam, mamlakat kodi bilan — «+998 90 123-45-67», «901234567» → 998901234567 */
export function metaPhone(phone: string): string | undefined {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('998')) return digits;
  if (digits.length === 9) return `998${digits}`;
  return digits.length >= 7 ? digits : undefined;
}

/** «Dilnoza Rahimova» → ism va familiya (bitta so'z — faqat ism) */
export function splitName(fullName: string): { first: string; last: string | null } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] ?? '', last: parts.length > 1 ? parts.slice(1).join(' ') : null };
}

/** Hodisa vaqti, soniya: buyurtma vaqti; kelajakda bo'lmaydi (Meta rad etadi) */
export const eventTime = (at: Date, now = new Date()) => Math.floor(Math.min(at.getTime(), now.getTime()) / 1000);

export interface Visitor {
  ip?: string | null;
  userAgent?: string | null;
  fbp?: string | null;
  fbc?: string | null;
}

function userData(visitor: Visitor, person?: { phone?: string | null; name?: string | null }) {
  const data = new sdk.UserData().setCountries(['uz']);
  const phone = person?.phone ? metaPhone(person.phone) : undefined;
  if (phone) data.setPhones([phone]);
  if (person?.name) {
    const { first, last } = splitName(person.name);
    if (first) data.setFirstNames([first]);
    if (last) data.setLastNames([last]);
  }
  if (visitor.ip) data.setClientIpAddress(visitor.ip);
  if (visitor.userAgent) data.setClientUserAgent(visitor.userAgent);
  if (visitor.fbp) data.setFbp(visitor.fbp);
  if (visitor.fbc) data.setFbc(visitor.fbc);
  return data;
}

export interface PurchaseInput {
  orderId: number;
  eventId: string;
  createdAt: Date;
  /** Pixel'dagi bilan bir xil: buyurtma jami (rahmat sahifasidagi `purchase.value`) */
  total: number;
  items: { productId: number | null; quantity: number; unitPrice: number }[];
  phone: string;
  name: string;
  sourceUrl: string;
  visitor: Visitor;
}

export function purchaseEvent(input: PurchaseInput, now = new Date()): ServerEvent {
  const items = input.items.filter((item): item is typeof item & { productId: number } => item.productId !== null);
  const custom = new sdk.CustomData()
    .setValue(input.total)
    .setCurrency('UZS')
    .setContentType('product')
    .setContentIds(items.map((item) => metaContentId(item.productId)))
    .setContents(items.map((item) => new sdk.Content().setId(metaContentId(item.productId)).setQuantity(item.quantity).setItemPrice(item.unitPrice)))
    .setNumItems(input.items.reduce((sum, item) => sum + item.quantity, 0))
    .setOrderId(String(input.orderId));
  return new sdk.ServerEvent()
    .setEventName('Purchase')
    .setEventTime(eventTime(input.createdAt, now))
    .setEventId(input.eventId)
    .setEventSourceUrl(input.sourceUrl)
    .setActionSource('website')
    .setUserData(userData(input.visitor, { phone: input.phone, name: input.name }))
    .setCustomData(custom);
}

export interface BrowserEventInput {
  name: BrowserEventName;
  eventId: string;
  /** Unix vaqt, soniya (server qabul qilgan payt) */
  time: number;
  sourceUrl: string;
  visitor: Visitor;
  contentIds?: string[];
  value?: number;
  numItems?: number;
}

export function browserEvent(input: BrowserEventInput): ServerEvent {
  const event = new sdk.ServerEvent()
    .setEventName(input.name)
    .setEventTime(input.time)
    .setEventId(input.eventId)
    .setEventSourceUrl(input.sourceUrl)
    .setActionSource('website')
    .setUserData(userData(input.visitor));
  if (input.contentIds?.length || input.value !== undefined || input.numItems !== undefined) {
    const custom = new sdk.CustomData();
    if (input.contentIds?.length) custom.setContentIds(input.contentIds).setContentType('product');
    if (input.value !== undefined) custom.setValue(input.value).setCurrency('UZS');
    if (input.numItems !== undefined) custom.setNumItems(input.numItems);
    event.setCustomData(custom);
  }
  return event;
}
