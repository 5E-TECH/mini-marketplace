import { RichText, type RichTextBaseProps } from '@/components/rich-text/RichText';
import { DeferredMedia } from './DeferredMedia';
import { VideoEmbed } from './VideoEmbed';

const MEDIA = { VideoEmbed, DeferredMedia };

/**
 * Mahsulot tavsifi va «To'lov va yetkazish» — umumiy renderer (FE-11) `variant="product"` bilan. Client komponentlar
 * (video muqovasi, kechiktirilgan rasmlar) shu yerdan beriladi, shuning uchun statik sahifalar JS'iga tushmaydi.
 */
export function ProductRichText(props: RichTextBaseProps) {
  return <RichText {...props} variant="product" media={MEDIA} />;
}
