import { jsonLdText } from '@/lib/seo/json-ld';

/** schema.org ma'lumoti (`application/ld+json`) — serverda chiziladi, botlar sahifa manbasidan o'qiydi */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(data) }} />;
}
