'use client';

import { useEffect, useRef, useState } from 'react';
import { preconnect } from 'react-dom';
import { PlayIcon } from '@/components/icons';
import { cn } from '@/lib/cn';
import type { ProductVideo } from '@/lib/product';
import { insetFocusRing } from './focus';

interface VideoEmbedProps {
  video: ProductVideo;
  /** Ekran o'quvchi va iframe sarlavhasi */
  title: string;
  /** «Videoni ko'rish» tugmasi yozuvi */
  playLabel: string;
  /** Birinchi ekrandagi asosiy rasm (galereyada rasm yo'q): muqova darhol, yuqori ustuvorlik bilan yuklanadi */
  priority?: boolean;
  className?: string;
}

/**
 * Mahsulot videosi. YouTube — avval faqat muqova rasmi (sahifa YouTube skriptlarini yuklamaydi, tezlik
 * buzilmaydi), bosilganda pleyer (youtube-nocookie) shu joyda ochiladi va o'ynaydi. JS bo'lmasa — havola
 * YouTube'da ochiladi. Video fayl — brauzerning o'z pleyeri, o'zi boshlanmaydi va oldindan yuklanmaydi.
 */
export function VideoEmbed({ video, title, playLabel, priority, className }: VideoEmbedProps) {
  const [playing, setPlaying] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  // Muqova (havola) pleyerga almashganda fokus yo'qolmasin — klaviatura bilan darhol boshqarish mumkin
  useEffect(() => {
    if (playing) frame.current?.focus();
  }, [playing]);
  const box = cn('relative overflow-hidden bg-ink', className);

  if (video.kind === 'file') {
    return (
      <div className={box}>
        {/* Mahsulot videosiga subtitr fayli yo'q (admin faqat video yuklaydi) */}
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video
          src={video.src}
          poster={video.poster}
          controls
          playsInline
          preload="none"
          aria-label={title}
          className="absolute inset-0 size-full object-contain"
        />
      </div>
    );
  }

  // Muqova birinchi ekranda bo'lsa — YouTube rasm serveriga ulanish sahifa boshida ochiladi
  if (priority) preconnect('https://i.ytimg.com');
  const start = video.start ? `&start=${video.start}` : '';
  if (playing) {
    return (
      <div className={box}>
        <iframe
          ref={frame}
          src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&playsinline=1&rel=0${start}`}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 size-full border-0"
        />
      </div>
    );
  }

  return (
    <a
      href={`https://www.youtube.com/watch?v=${video.id}${video.start ? `&t=${video.start}` : ''}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        event.preventDefault();
        setPlaying(true);
      }}
      aria-label={`${playLabel}: ${title}`}
      className={cn(box, 'group block text-white no-underline hover:text-white', insetFocusRing)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`}
        alt=""
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        className="absolute inset-0 size-full object-cover opacity-90"
      />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-ink/75 transition-colors duration-150 group-hover:bg-sale">
          <PlayIcon size={28} className="translate-x-0.5" />
        </span>
      </span>
    </a>
  );
}
