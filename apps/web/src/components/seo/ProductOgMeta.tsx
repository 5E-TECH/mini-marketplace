import { productOgTags, type ProductOgInput } from '@/lib/seo/open-graph';

/**
 * Mahsulot Open Graph teglari (META-01, TZ 7.1): `og:type=product`, `product:price:*`, `product:availability`,
 * `product:retailer_item_id` va boshqalar — `property=` atributi bilan (Meta, Telegram va Pixel mikrodata shuni
 * o'qiydi). React 19 `<meta>` ni sahifaning qayerida bo'lmasin `<head>` ga ko'taradi: serverdan kelgan HTML'da ham
 * `<head>` ichida (sahifa `Suspense` siz chiziladi). Qiymatlar React tomonidan kodlanadi — nomdagi qo'shtirnoq va `&`
 * tegni buzmaydi.
 *
 * Shu teglar chiziladigan sahifa metadata'sida `og: { type: 'product' }` bo'lishi shart — aks holda `og:type` ikki
 * marta (`website` va `product`) chiqadi.
 */
export function ProductOgMeta({ product, price }: { product: ProductOgInput; price: number }) {
  return (
    <>
      {productOgTags(product, price).map((tag) => (
        <meta key={tag.property} property={tag.property} content={tag.content} />
      ))}
    </>
  );
}
