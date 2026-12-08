import { productTotal } from '@/lib/seo/sitemap-data';
import { sitemapFiles, sitemapIndexXml } from '@/lib/seo/sitemap';
import { unavailableResponse, xmlResponse } from '@/lib/seo/sitemap-response';
import { siteUrl } from '@/lib/site-url';

// Build paytida API yo'q (CI, Docker) — har so'rovda (API javoblari 15 daqiqa keshda)
export const dynamic = 'force-dynamic';

/**
 * Sitemap indeksi: `/sitemap/pages.xml` va mahsulotlar fayllari (1000 tadan). Manzillar `NEXT_PUBLIC_SITE_URL`
 * bilan — staging o'z domenini beradi, lekin u yerda robots.txt hammasini yopadi.
 */
export async function GET() {
  try {
    return xmlResponse(sitemapIndexXml(siteUrl(), sitemapFiles(await productTotal())));
  } catch (error) {
    return unavailableResponse(error);
  }
}
