/**
 * Sahifadan ketish boshlandi — havolasiz `router.push` (qidiruv formasi, klaviaturada tanlangan taklif). Havola
 * bosilishini sahifadagilar `click` dan o'zi biladi; bu — qolgan yo'llar uchun.
 *
 * Cheksiz ro'yxat (`ProductGrid`) shu paytda yangi sahifa so'ramaydi va kech kelgan javobni URL'ga yozmaydi:
 * `history.replaceState` Next'ning boshlangan o'tishini bekor qilib yuborardi (sekin internetda qidiruv ochilmasdi).
 */
export const LEAVING_EVENT = 'nafis:leaving';

export function announceLeaving(): void {
  window.dispatchEvent(new Event(LEAVING_EVENT));
}
