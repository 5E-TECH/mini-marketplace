'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { GalleryLightbox } from '@/components/product/GalleryLightbox';
import type { ProductPhoto } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import type { EditorImage } from './media';

interface EditorZoomProps {
  /** Shu rasm turgan guruh: galereyaning hamma rasmlari yoki bitta rasm — oynada surib ko'riladi */
  images: EditorImage[];
  index: number;
  /** Oyna nomi (ekran o'quvchi) — mahsulot nomi */
  name: string;
  /** Havola nomi: «Kattalashtirish: <alt>» */
  label: string;
  children: ReactNode;
  className?: string;
}

/**
 * Mahsulot tavsifidagi rasm bosilsa — mahsulot galereyasidagi oyna (`GalleryLightbox`: surish, ×2.5, Esc va
 * «Orqaga» yopadi). JS siz (yoki yangi oynada ochish uchun Ctrl/⌘) — asl fayl havolasi. Faqat mahsulot sahifasi
 * yuklaydi (`ProductRichText`), statik sahifalar JS'iga tushmaydi.
 */
export function EditorZoom({ images, index, name, label, children, className }: EditorZoomProps) {
  const [open, setOpen] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);
  const photos = useMemo<ProductPhoto[]>(
    () =>
      images.map((image) => {
        // Fayl o'lchami (API bergan) bo'lsa — o'sha va siqilgan variantlar: oyna mahsulot galereyasidagidek ekranga
        // yetadigan AVIF/WebP ni, ×2.5 da asl faylni oladi
        if (image.naturalWidth !== null && image.naturalHeight !== null) {
          return {
            url: image.src,
            width: image.naturalWidth,
            height: image.naturalHeight,
            sources: image.sources,
            alt: image.alt,
          };
        }
        // Aks holda muharrir o'lchami — ko'rsatish o'lchami, faylniki emas. Faqat ikkalasi bo'lsa (nisbat aniq)
        // beriladi; bittasi bo'lsa oyna ×2.5 da uni faylning haqiqiy ikkinchi o'lchami bilan qo'shib, rasmni cho'zib
        // yuborardi — shuning uchun ikkalasi ham null: oyna yuklangan rasmning `naturalWidth/Height` ini oladi
        const both = image.width !== null && image.height !== null;
        return {
          url: image.src,
          width: both ? image.width : null,
          height: both ? image.height : null,
          sources: [],
          alt: image.alt,
        };
      }),
    [images],
  );
  const image = images[index];
  if (!image) return children;
  return (
    <>
      <a
        ref={link}
        href={image.src}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        onClick={(event) => {
          // Yangi oynada ochish (Ctrl/⌘/Shift yoki o'rta tugma) — brauzerga qoldiriladi
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          setOpen(true);
        }}
        className={cn('block cursor-zoom-in rounded-card', className)}
      >
        {children}
      </a>
      {open && (
        <GalleryLightbox
          images={photos}
          name={name}
          initialIndex={index}
          onClose={() => {
            setOpen(false);
            // Fokus bosilgan rasmga qaytadi (klaviatura bilan davom etish mumkin)
            link.current?.focus();
          }}
        />
      )}
    </>
  );
}
