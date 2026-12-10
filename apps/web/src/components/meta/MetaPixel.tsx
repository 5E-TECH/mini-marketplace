import type { Locale } from '@/i18n/config';
import { getSiteConfig } from '@/lib/api/site';
import { pixelScript, resolvePixelId } from '@/lib/meta/pixel';
import { MetaPageView } from './MetaPageView';

/**
 * Meta Pixel (META-02): `[locale]` layoutida — do'kon sahifalari ham, reklama buyurtma sahifasi (`/order/<slug>`)
 * ham. Pixel ID admin sozlamalaridan (`GET /site/config` → `meta.pixelId`, so'rov sahifa bilan umumiy — React
 * `cache`). Qaysi muhitda yoqilishi — `resolvePixelId` (staging va lokal — o'chiq).
 *
 * ID yo'q bo'lsa — hech narsa chiqmaydi: `fbevents.js` yuklanmaydi, `fbq` va `nafisMeta` yo'q, hodisalar
 * (`trackMetaEvent`) jim qaytadi. Admin panel (apps/admin) Pixel'ni umuman yuklamaydi.
 */
export async function MetaPixel({ locale }: { locale: Locale }) {
  const pixelId = await resolvePixelId(async () => (await getSiteConfig(locale)).meta.pixelId);
  if (!pixelId) return null;
  const loader = pixelScript(pixelId);
  return (
    <>
      <script id="meta-pixel" dangerouslySetInnerHTML={{ __html: loader }} />
      {/* Sahifa klientda chizilsa (404 qobig'i) yuklovchini o'zi qo'yadi */}
      <MetaPageView loader={loader} />
    </>
  );
}
