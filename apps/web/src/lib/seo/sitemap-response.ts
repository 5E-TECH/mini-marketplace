/** Sitemap javobi: XML, proksi/CDN 15 daqiqa keshlaydi (API keshi bilan bir xil) */
export function xmlResponse(xml: string): Response {
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=900',
    },
  });
}

/**
 * API ishlamasa — 503 + `Retry-After`: bo'sh sitemap berilmaydi (qidiruv tizimi «hammasi o'chdi» deb o'ylamasin),
 * bot keyinroq qayta oladi.
 */
export function unavailableResponse(error: unknown): Response {
  console.error('[sitemap] API dan olinmadi:', error);
  return new Response('Sitemap vaqtincha tayyor emas', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '300', 'Cache-Control': 'no-store' },
  });
}
