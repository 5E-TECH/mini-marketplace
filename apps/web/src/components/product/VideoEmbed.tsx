'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { preconnect } from 'react-dom';
import { AlertIcon, InstagramIcon, PlayIcon } from '@/components/icons';
import {
  INSTAGRAM_FRAME,
  INSTAGRAM_PADDING,
  instagramEmbedUrl,
  instagramPageUrl,
  isMissingYoutubeThumb,
  type EmbedVideo,
  type InstagramVideo,
} from '@/components/rich-text/media';
import { useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { insetFocusRing } from './focus';

interface VideoEmbedProps {
  /** YouTube, video fayl yoki (muharrir tavsifida) Instagram Reels */
  video: EmbedVideo;
  /** Ekran o'quvchi va iframe sarlavhasi */
  title: string;
  /** «Videoni ko'rish» tugmasi yozuvi */
  playLabel: string;
  /** Birinchi ekrandagi asosiy rasm (galereyada rasm yo'q): muqova darhol, yuqori ustuvorlik bilan yuklanadi */
  priority?: boolean;
  /**
   * Video fayl muqovasi (poster) gidratsiyadan keyin, video ekranga yaqinlashganda yuklanadi — tavsif videosi
   * birinchi ekrandagi asosiy rasm (LCP) bilan tarmoqni bo'lishmasin (FE-12 «video sahifani sekinlashtirmaydi»)
   */
  lazyPoster?: boolean;
  className?: string;
}

/**
 * Mahsulot videosi. YouTube — avval faqat muqova rasmi (sahifa YouTube skriptlarini yuklamaydi, tezlik
 * buzilmaydi), bosilganda pleyer (youtube-nocookie) shu joyda ochiladi va o'ynaydi. JS bo'lmasa — havola
 * YouTube'da ochiladi. Video fayl — brauzerning o'z pleyeri, o'zi boshlanmaydi va oldindan yuklanmaydi.
 * Instagram Reels — muqova o'rnida Instagram belgisi, bosilganda Instagram'ning o'z pleyeri (embed).
 *
 * Video o'chirilgan bo'lsa (YouTube muqova o'rniga 120×90 bo'sh rasm beradi, fayl topilmaydi) — o'z joyida xabar,
 * sahifa buzilmaydi. O'chirilgan Reels'ni oldindan bilib bo'lmaydi: bosilganda Instagram o'zi xabar ko'rsatadi.
 */
export function VideoEmbed({ video, title, playLabel, priority, lazyPoster, className }: VideoEmbedProps) {
  const [playing, setPlaying] = useState(false);
  // 'focus' — fokus pleyerda edi (masalan, Space bilan ijro): xabar fokusni oladi, ekran o'quvchi uni o'qiydi
  const [missing, setMissing] = useState<false | true | 'focus'>(false);
  const markMissing = useCallback((from?: Element | null) => {
    setMissing(from?.contains(document.activeElement) ? 'focus' : true);
  }, []);
  const frame = useRef<HTMLIFrameElement>(null);
  // Muqova (havola) pleyerga almashganda fokus yo'qolmasin — klaviatura bilan darhol boshqarish mumkin
  useEffect(() => {
    if (playing) frame.current?.focus();
  }, [playing]);
  const box = cn('relative overflow-hidden bg-ink', className);

  if (missing) return <VideoUnavailable className={className} focus={missing === 'focus'} />;

  if (video.kind === 'instagram') {
    return <InstagramEmbed video={video} title={title} playLabel={playLabel} className={className} />;
  }

  if (video.kind === 'file') {
    return (
      <div className={box}>
        <FileVideo
          src={video.src}
          poster={video.poster}
          title={title}
          lazyPoster={lazyPoster === true && !priority}
          onMissing={markMissing}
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
      <YoutubeThumb id={video.id} priority={priority} onMissing={markMissing} />
      <PlayBadge />
    </a>
  );
}

function PlayBadge() {
  return (
    <span className="absolute inset-0 flex items-center justify-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-ink/75 transition-colors duration-150 group-hover:bg-sale">
        <PlayIcon size={28} className="translate-x-0.5" />
      </span>
    </span>
  );
}

/**
 * YouTube muqovasi. O'chirilgan yoki yopiq video uchun YouTube 404 bilan 120×90 bo'sh rasm qaytaradi — faqat shuni
 * ko'rsa video «mavjud emas». Rasm gidratsiyadan oldin yuklangan bo'lishi mumkin — `onLoad` o'tkazib yuborilgan
 * bo'lsa, birinchi effektda tekshiriladi. Rasm umuman yuklanmasa (sekin tarmoq, i.ytimg.com bloklangan) — bu
 * video o'chirilgani emas: muqova o'rnida qora fon qoladi, bosilsa pleyer ochiladi.
 */
function YoutubeThumb({
  id,
  priority,
  onMissing,
}: {
  id: string;
  priority?: boolean;
  onMissing: (from?: Element | null) => void;
}) {
  const img = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    if (img.current && isMissingYoutubeThumb(img.current)) onMissing(img.current.parentElement);
  }, [onMissing]);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={img}
      src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
      alt=""
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      onLoad={(event) => {
        if (isMissingYoutubeThumb(event.currentTarget)) onMissing(event.currentTarget.parentElement);
      }}
      onError={() => setBroken(true)}
      className={cn('absolute inset-0 size-full object-cover opacity-90', broken && 'invisible')}
    />
  );
}

/**
 * Fayl topilmadi yoki o'qib bo'lmaydi (404, buzilgan fayl) — `MEDIA_ERR_SRC_NOT_SUPPORTED` / `MEDIA_ERR_DECODE`.
 * Tarmoq uzilishi (`MEDIA_ERR_NETWORK`) yoki to'xtatish — video bor: brauzer pleyeri qoladi, qayta urinish mumkin.
 */
const isMissingVideo = (video: HTMLVideoElement) => video.error?.code === 4 || video.error?.code === 3;

/**
 * Element ekranga yaqinlashganda (`rootMargin`) — bir marta `true`. Serverda — `false` (muqova HTML'ga yozilmaydi).
 * IntersectionObserver yo'q muhitda (juda eski brauzer, jsdom) — darhol `true`.
 */
function useNearViewport(ref: RefObject<Element | null>, enabled: boolean) {
  const [near, setNear] = useState(
    () => !enabled || (typeof window !== 'undefined' && !('IntersectionObserver' in window)),
  );
  useEffect(() => {
    const element = ref.current;
    if (near || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: '800px 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near, ref]);
  return near;
}

/**
 * Video fayl: oldindan yuklanmaydi (`preload="none"`), o'zi boshlanmaydi. Fayl o'chirilgan bo'lsa — ijro bosilganda
 * xato (`error`) keladi va o'rnida xabar chiqadi. Xato gidratsiyadan oldin kelgan bo'lsa — `video.error`.
 * `lazyPoster` — muqova serverda yozilmaydi, gidratsiyadan keyin video ekranga yaqinlashganda qo'yiladi.
 */
function FileVideo({
  src,
  poster,
  title,
  lazyPoster,
  onMissing,
}: {
  src: string;
  poster?: string;
  title: string;
  lazyPoster: boolean;
  onMissing: (from?: Element | null) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const near = useNearViewport(ref, lazyPoster);
  useEffect(() => {
    if (ref.current && isMissingVideo(ref.current)) onMissing(ref.current);
  }, [onMissing]);
  return (
    // Mahsulot videosiga subtitr fayli yo'q (admin faqat video yuklaydi)
    // eslint-disable-next-line jsx-a11y/media-has-caption
    <video
      ref={ref}
      src={src}
      poster={near ? poster : undefined}
      controls
      playsInline
      preload="none"
      aria-label={title}
      onError={(event) => {
        if (isMissingVideo(event.currentTarget)) onMissing(event.currentTarget);
      }}
      className="absolute inset-0 size-full object-contain"
    />
  );
}

/**
 * «Video mavjud emas» — video joyida, o'sha o'lchamda (sahifa sakramaydi). Fokus o'chgan pleyerda bo'lgan bo'lsa —
 * xabarga o'tadi (sahifa boshiga qaytib ketmaydi, ekran o'quvchi xabarni o'qiydi).
 */
function VideoUnavailable({ className, focus }: { className?: string; focus?: boolean }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <div
      ref={ref}
      role="status"
      tabIndex={-1}
      className={cn(
        'flex flex-col items-center justify-center gap-2 bg-surface px-4 text-center text-sm leading-5 text-muted',
        className,
      )}
    >
      <AlertIcon size={24} className="text-muted" />
      <span className="font-semibold text-ink">{t('richText.videoUnavailable')}</span>
      <span>{t('richText.videoUnavailableHint')}</span>
    </div>
  );
}

/**
 * Instagram Reels: avval muqova (Instagram skriptlari va iframe sahifa bilan yuklanmaydi), bosilganda Instagram'ning
 * o'z embed sahifasi — video uning ichida ijro etiladi, o'zi boshlanmaydi. Balandlik: avval formula
 * (`INSTAGRAM_FRAME`), keyin Instagram `MEASURE` xabarida aytgan aniq balandlik. JS siz — Instagram'dagi havola.
 */
function InstagramEmbed({
  video,
  title,
  playLabel,
  className,
}: {
  video: InstagramVideo;
  title: string;
  playLabel: string;
  className?: string;
}) {
  const t = useT();
  const [playing, setPlaying] = useState(false);
  const [height, setHeight] = useState<number | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!playing) return;
    frame.current?.focus();
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.instagram.com' || event.source !== frame.current?.contentWindow) return;
      try {
        const data: unknown = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        const measured = (data as { type?: unknown; details?: { height?: unknown } } | null)?.details?.height;
        if ((data as { type?: unknown } | null)?.type === 'MEASURE' && typeof measured === 'number') {
          setHeight(Math.round(Math.min(2000, Math.max(200, measured))));
        }
      } catch {
        // Boshqa formatdagi xabar — e'tiborsiz
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [playing]);

  // En cheklovi tashqi qutida, balandlik (padding foizi yoki o'lchangan qiymat) ichkisida — foiz ota-element eni
  // bo'yicha hisoblanadi (`INSTAGRAM_PADDING`)
  const box = (height ? { height } : { paddingBottom: INSTAGRAM_PADDING }) satisfies CSSProperties;

  return (
    <div className={cn('w-full', className)} style={{ maxWidth: INSTAGRAM_FRAME.maxWidth }}>
      {playing ? (
        <div className="relative overflow-hidden rounded-card border border-line bg-white" style={box}>
          <iframe
            ref={frame}
            src={instagramEmbedUrl(video)}
            title={title}
            scrolling="no"
            allow="encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            className="absolute inset-0 size-full border-0"
          />
        </div>
      ) : (
        <a
          href={instagramPageUrl(video)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => {
            event.preventDefault();
            setPlaying(true);
          }}
          aria-label={`${playLabel}: ${title} (Instagram)`}
          style={box}
          className={cn(
            'group relative block overflow-hidden rounded-card bg-ink text-white no-underline hover:text-white',
            insetFocusRing,
          )}
        >
          <span className="absolute inset-x-0 top-0 flex items-center gap-2 p-4 text-sm font-semibold">
            <InstagramIcon size={22} strokeWidth={1.8} />
            {t('richText.instagramReels')}
          </span>
          <PlayBadge />
        </a>
      )}
    </div>
  );
}
