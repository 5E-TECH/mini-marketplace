import { EditorZoom } from '@/components/rich-text/EditorZoom';
import { RichText, type RichTextBaseProps } from '@/components/rich-text/RichText';
import { DeferredMedia } from './DeferredMedia';
import { VideoEmbed } from './VideoEmbed';

const MEDIA = { VideoEmbed, DeferredMedia, Zoom: EditorZoom };

/**
 * Mahsulot tavsifi va «To'lov va yetkazish» — umumiy renderer (FE-11) `variant="product"` bilan. Client komponentlar
 * (video muqovasi va Reels, kechiktirilgan rasmlar, rasmni kattalashtirish) shu yerdan beriladi, shuning uchun
 * statik sahifalar JS'iga tushmaydi.
 */
export function ProductRichText(props: RichTextBaseProps) {
  return <RichText {...props} variant="product" media={MEDIA} />;
}
