import { pageSitemapEntries, productSitemapEntries } from '@/lib/seo/sitemap-data';
import { parseSitemapFile, urlsetXml } from '@/lib/seo/sitemap';
import { unavailableResponse, xmlResponse } from '@/lib/seo/sitemap-response';
import { siteUrl } from '@/lib/site-url';

export const dynamic = 'force-dynamic';

const notFound = () => new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain' } });

/** `/sitemap/pages.xml` — sahifalar va kategoriyalar; `/sitemap/products-N.xml` — mahsulotlar */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const file = parseSitemapFile((await params).file);
  if (!file) return notFound();
  try {
    const entries = file.kind === 'pages' ? await pageSitemapEntries() : await productSitemapEntries(file.part);
    return entries ? xmlResponse(urlsetXml(siteUrl(), entries)) : notFound();
  } catch (error) {
    return unavailableResponse(error);
  }
}
