import { fireEvent, render, screen } from '@testing-library/react';
import { EditorZoom } from './EditorZoom';

/*
 * FE-12 review: muharrir o'lchami — ko'rsatish o'lchami. Bittasi (faqat `width`) berilsa, oyna ×2.5 da uni faylning
 * haqiqiy ikkinchi o'lchami bilan qo'shib rasmni cho'zardi — shuning uchun oynaga ikkalasi bo'lsagina beriladi.
 */
const lightbox = vi.hoisted(() => ({
  props: null as null | { images: { width: number | null; height: number | null }[] },
}));
vi.mock('@/components/product/GalleryLightbox', () => ({
  GalleryLightbox: (props: { images: { width: number | null; height: number | null }[] }) => {
    lightbox.props = props;
    return null;
  },
}));

it('faqat eni ma’lum rasm — oynaga o‘lchamsiz (rasmning o‘z nisbati); ikkalasi ma’lum — o‘zgarmaydi', () => {
  render(
    <EditorZoom
      images={[
        { src: 'https://cdn.nafis.uz/a.jpg', alt: 'A', width: 640, height: null },
        { src: 'https://cdn.nafis.uz/b.jpg', alt: 'B', width: 800, height: 600 },
        { src: 'https://cdn.nafis.uz/c.jpg', alt: 'C', width: null, height: 300 },
      ]}
      index={0}
      name="Futbolka"
      label="Kattalashtirish: A"
    >
      <span>A</span>
    </EditorZoom>,
  );
  fireEvent.click(screen.getByRole('link', { name: 'Kattalashtirish: A' }));
  expect(lightbox.props?.images.map((image) => [image.width, image.height])).toEqual([
    [null, null],
    [800, 600],
    [null, null],
  ]);
});
