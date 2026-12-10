import { fireEvent, render, screen } from '@testing-library/react';
import { EditorZoom } from './EditorZoom';

/*
 * FE-12 review: muharrir o'lchami — ko'rsatish o'lchami. Bittasi (faqat `width`) berilsa, oyna ×2.5 da uni faylning
 * haqiqiy ikkinchi o'lchami bilan qo'shib rasmni cho'zardi — shuning uchun oynaga ikkalasi bo'lsagina beriladi.
 */
type Photo = { url: string; width: number | null; height: number | null; sources: { type: string; srcset: string }[] };
const lightbox = vi.hoisted(() => ({
  props: null as null | { images: Photo[] },
}));
vi.mock('@/components/product/GalleryLightbox', () => ({
  GalleryLightbox: (props: { images: Photo[] }) => {
    lightbox.props = props;
    return null;
  },
}));

/** API fayl ma'lumotini bermagan rasm (eski yozuv yoki bazada yo'q fayl) */
const noFile = { naturalWidth: null, naturalHeight: null, sources: [] };

it('faqat eni ma’lum rasm — oynaga o‘lchamsiz (rasmning o‘z nisbati); ikkalasi ma’lum — o‘zgarmaydi', () => {
  render(
    <EditorZoom
      images={[
        { src: 'https://cdn.nafis.uz/a.jpg', alt: 'A', width: 640, height: null, ...noFile },
        { src: 'https://cdn.nafis.uz/b.jpg', alt: 'B', width: 800, height: 600, ...noFile },
        { src: 'https://cdn.nafis.uz/c.jpg', alt: 'C', width: null, height: 300, ...noFile },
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

it('fayl o‘lchami va variantlari bor rasm — oynaga faylning o‘zi (muharrir o‘lchami emas) va AVIF/WebP srcset', () => {
  const sources = [
    { type: 'image/avif', srcset: 'https://cdn.nafis.uz/w400.avif 400w, https://cdn.nafis.uz/w800.avif 800w' },
  ];
  render(
    <EditorZoom
      images={[
        {
          src: 'https://cdn.nafis.uz/d.jpg',
          alt: 'D',
          width: 320,
          height: null,
          naturalWidth: 2560,
          naturalHeight: 1920,
          sources,
        },
      ]}
      index={0}
      name="Futbolka"
      label="Kattalashtirish: D"
    >
      <span>D</span>
    </EditorZoom>,
  );
  fireEvent.click(screen.getByRole('link', { name: 'Kattalashtirish: D' }));
  expect(lightbox.props?.images).toEqual([
    expect.objectContaining({ url: 'https://cdn.nafis.uz/d.jpg', width: 2560, height: 1920, sources }),
  ]);
});
