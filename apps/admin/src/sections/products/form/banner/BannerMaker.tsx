import { Alert, App, Button, Input, Modal, Segmented, Select } from 'antd';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ApiError, errorMessage, isAbortError, NetworkError } from '@/api/client';
import { CloseIcon, SparkIcon } from '../icons';
import { LIMITS } from '../values';
import {
  BANNER_DESIGNS,
  BANNER_ICON_LABELS,
  BANNER_ICON_PATHS,
  BANNER_ICONS,
  BANNER_LIMITS,
  bannerFileName,
  DEFAULT_FEATURES,
  textsFromName,
  type BannerDesign,
  type BannerFeature,
  type BannerIcon,
  type BannerTexts,
  type PhotoFit,
} from './designs';
import { bannerFile, bannerPreview, loadBannerFonts, loadBannerPhoto, type BannerPhoto } from './render';
import './banner.css';

/** Bannerga qo'yiladigan surat — galereyadagi rasm */
export interface BannerSource {
  mediaId: number;
  /** To'liq o'lchamli rasm */
  url: string;
  /** Tanlovdagi kichik ko'rinish */
  thumbnailUrl: string;
  /** Shu sahifada yuklangan fayl — internetsiz, darhol chiziladi */
  file?: File;
}

/** Matn o'zgarganda oldindan ko'rish shuncha kutib qayta chiziladi (har harfda emas) */
const PREVIEW_DELAY_MS = 150;

function problemText(error: unknown): string {
  if (error instanceof ApiError || error instanceof NetworkError) return errorMessage(error);
  if (error instanceof Error && error.message) return error.message;
  return errorMessage(error);
}

// --- surat va oldindan ko'rish ----------------------------------------------------

/** Ochilgan suratlar: taklif va oyna bitta suratni qayta yuklamasin */
const photos = new Map<File | string, Promise<BannerPhoto>>();

function photoOf(file: File | undefined, url: string): Promise<BannerPhoto> {
  const key = file ?? url;
  let promise = photos.get(key);
  if (!promise) {
    promise = loadBannerPhoto(key);
    photos.set(key, promise);
    promise.catch(() => photos.delete(key));
    for (const old of photos.keys()) {
      if (photos.size <= 12) break;
      photos.delete(old);
    }
  }
  return promise;
}

type PhotoState =
  { status: 'loading' } | { status: 'ready'; photo: BannerPhoto } | { status: 'error'; message: string };

const LOADING: PhotoState = { status: 'loading' };

function useBannerPhoto(file: File | undefined, url: string | undefined): PhotoState {
  const key = file ?? url ?? null;
  const [state, setState] = useState<{ key: File | string | null; value: PhotoState }>({ key: null, value: LOADING });
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    photoOf(file, url).then(
      (photo) => {
        if (!cancelled) setState({ key: file ?? url, value: { status: 'ready', photo } });
      },
      (error: unknown) => {
        if (!cancelled) setState({ key: file ?? url, value: { status: 'error', message: problemText(error) } });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [file, url]);
  return key !== null && state.key === key ? state.value : LOADING;
}

const allText = (texts: BannerTexts) => [texts.title, texts.tag, ...texts.features.map((item) => item.text)].join(' ');

const nextTask = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0));

/** 6 dizaynning kichik ko'rinishi (bittadan, sahifa qotib qolmasin) */
function useBannerPreviews(photo: BannerPhoto | null, texts: BannerTexts, fit: PhotoFit) {
  const [previews, setPreviews] = useState<{ photo: BannerPhoto | null; urls: Record<string, string> }>({
    photo: null,
    urls: {},
  });
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (!photo) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        await loadBannerFonts(allText(texts));
        for (const design of BANNER_DESIGNS) {
          if (cancelled) return;
          let url: string;
          try {
            url = bannerPreview(design, photo, texts, fit);
          } catch (error) {
            if (!cancelled) setFailure(problemText(error));
            return;
          }
          if (cancelled) return;
          setFailure(null);
          setPreviews((current) => ({
            photo,
            urls: { ...(current.photo === photo ? current.urls : {}), [design.id]: url },
          }));
          await nextTask();
        }
      })();
    }, PREVIEW_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [photo, texts, fit]);
  return { urls: previews.photo === photo ? previews.urls : {}, failure };
}

function defaultTexts(productName: string): BannerTexts {
  return { ...textsFromName(productName), features: DEFAULT_FEATURES.map((feature) => ({ ...feature })) };
}

function IconGlyph({ icon, size = 18 }: { icon: BannerIcon; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {BANNER_ICON_PATHS[icon].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

// --- yuklangandan keyingi taklif ------------------------------------------------

interface BannerOfferProps {
  source: BannerSource;
  productName: string;
  onPick(designId: string): void;
  onDismiss(): void;
}

/**
 * Rasm yuklangach — shu suratdan 6 xil banner (mahsulot nomi bilan). Bittasi bosilsa — oyna ochiladi: matnni
 * tuzatib, «Banner qoʻshish». Sahifani to'smaydi (fokusni olmaydi), keraksiz bo'lsa — yopiladi.
 */
export function BannerOffer({ source, productName, onPick, onDismiss }: BannerOfferProps) {
  const titleId = useId();
  const photo = useBannerPhoto(source.file, source.url);
  const texts = useMemo(() => defaultTexts(productName), [productName]);
  const { urls, failure } = useBannerPreviews(photo.status === 'ready' ? photo.photo : null, texts, 'auto');
  const problem = photo.status === 'error' ? photo.message : failure;
  return (
    <div className="adm-pf-offer" role="group" aria-labelledby={titleId}>
      <div className="adm-pf-offer__head">
        <div>
          <p id={titleId} className="adm-pf-offer__title">
            <SparkIcon size={16} /> Banner tanlang
          </p>
          <p className="adm-pf-hint">
            Rasmdan 6 xil banner tayyorlandi. Tanlaganingiz asosiy rasm boʻladi — saytda va reklamada birinchi chiqadi.
          </p>
        </div>
        <Button
          type="text"
          size="small"
          icon={<CloseIcon size={16} />}
          title="Yopish"
          aria-label="Banner taklifini yopish"
          onClick={onDismiss}
        />
      </div>
      {problem ? (
        <p className="adm-pf-offer__problem" role="alert">
          Bu rasmdan banner chizib boʻlmadi: {problem}
        </p>
      ) : (
        <ul className="adm-pf-offer__grid">
          {BANNER_DESIGNS.map((design) => {
            const url = urls[design.id];
            return (
              <li key={design.id}>
                <button
                  type="button"
                  className="adm-pf-offer__item"
                  aria-label={`«${design.name}» bannerini tanlash`}
                  onClick={() => onPick(design.id)}
                >
                  {url ? <img src={url} alt="" /> : <span className="adm-pf-offer__wait" aria-hidden="true" />}
                  <span className="adm-pf-offer__name">{design.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// --- banner oynasi --------------------------------------------------------------

export interface BannerMakerProps {
  open: boolean;
  sources: BannerSource[];
  initialSourceId: number | null;
  initialDesignId?: string | null;
  productName: string;
  /** Galereyada joy yo'q (ko'pi bilan LIMITS.images) */
  full: boolean;
  /** Tayyor banner faylini yuklab, galereyaning boshiga qo'yish; xato bo'lsa — oynada ko'rsatiladi */
  onAdd(file: File, signal: AbortSignal): Promise<void>;
  onClose(): void;
  afterClose?(): void;
}

const FIT_OPTIONS: { label: string; value: PhotoFit }[] = [
  { label: 'Avtomatik', value: 'auto' },
  { label: 'Toʻldirish', value: 'cover' },
  { label: 'Butunligicha', value: 'contain' },
];

/**
 * «Banner yasash» oynasi: dizayn (6 ta), surat (galereyadan), surat joylashuvi, sarlavha, yorliq va 3 ta afzallik.
 * «Banner qoʻshish» — 1200 × 1500 JPEG yuklanadi va galereyaning boshiga (asosiy rasm) qo'yiladi; surat o'z o'rnida
 * qoladi.
 */
export function BannerMaker({
  open,
  sources,
  initialSourceId,
  initialDesignId,
  productName,
  full,
  onAdd,
  onClose,
  afterClose,
}: BannerMakerProps) {
  const { message } = App.useApp();
  const ids = { title: useId(), tag: useId(), designs: useId(), photos: useId(), fit: useId(), features: useId() };
  const [designId, setDesignId] = useState(
    BANNER_DESIGNS.some((design) => design.id === initialDesignId)
      ? (initialDesignId as string)
      : (BANNER_DESIGNS[0]?.id ?? ''),
  );
  const [sourceId, setSourceId] = useState<number | null>(initialSourceId ?? sources[0]?.mediaId ?? null);
  const [fit, setFit] = useState<PhotoFit>('auto');
  const [texts, setTexts] = useState<BannerTexts>(() => defaultTexts(productName));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  const source = sources.find((item) => item.mediaId === sourceId) ?? sources[0] ?? null;
  const design: BannerDesign =
    BANNER_DESIGNS.find((item) => item.id === designId) ?? (BANNER_DESIGNS[0] as BannerDesign);
  const photo = useBannerPhoto(source?.file, source?.url);
  const ready = photo.status === 'ready' ? photo.photo : null;
  const { urls, failure } = useBannerPreviews(ready, texts, fit);
  const photoProblem = photo.status === 'error' ? `Rasmni ochib boʻlmadi: ${photo.message}` : null;

  // Oyna yopilsa yoki sahifadan chiqilsa — yuklanayotgan banner to'xtaydi
  useEffect(() => () => controller.current?.abort(), []);

  const setFeature = (index: number, patch: Partial<BannerFeature>) =>
    setTexts((current) => ({
      ...current,
      features: current.features.map((feature, position) => (position === index ? { ...feature, ...patch } : feature)),
    }));

  const cancel = () => {
    controller.current?.abort();
    onClose();
  };

  const submit = async () => {
    if (!ready || busy || full) return;
    setBusy(true);
    setProblem(null);
    const current = new AbortController();
    controller.current = current;
    try {
      await loadBannerFonts(allText(texts));
      const file = await bannerFile(design, ready, texts, fit, bannerFileName(texts.title, design));
      await onAdd(file, current.signal);
      void message.success('Banner qoʻshildi — endi u asosiy rasm');
      onClose();
    } catch (error) {
      if (!isAbortError(error)) setProblem(problemText(error));
    } finally {
      setBusy(false);
    }
  };

  const preview = urls[design.id];

  return (
    <Modal
      open={open}
      title="Banner yasash"
      width={1040}
      centered
      onCancel={cancel}
      afterClose={afterClose}
      destroyOnHidden
      rootClassName="adm-pf-maker-modal"
      footer={[
        <Button key="cancel" onClick={cancel}>
          Bekor qilish
        </Button>,
        <Button
          key="add"
          type="primary"
          loading={busy}
          disabled={!ready || full}
          icon={<SparkIcon size={16} />}
          onClick={() => void submit()}
        >
          {busy ? 'Yuklanmoqda…' : 'Banner qoʻshish'}
        </Button>,
      ]}
    >
      <div className="adm-pf-maker">
        <div className="adm-pf-maker__preview">
          {preview ? (
            <img src={preview} alt={`«${design.name}» banneri`} />
          ) : (
            <span className="adm-pf-maker__wait">{photoProblem ? null : 'Tayyorlanmoqda…'}</span>
          )}
        </div>

        <div className="adm-pf-maker__controls">
          {full ? (
            <Alert
              type="warning"
              showIcon
              title={`Galereyada ${LIMITS.images} ta rasm bor`}
              description="Banner qoʻshish uchun avval bitta rasmni olib tashlang."
            />
          ) : null}
          {photoProblem || failure || problem ? (
            <Alert type="error" showIcon title={problem ?? photoProblem ?? failure} />
          ) : null}

          <fieldset className="adm-pf-maker__group">
            <legend id={ids.designs}>Dizayn</legend>
            <div className="adm-pf-maker__designs">
              {BANNER_DESIGNS.map((item) => {
                const url = urls[item.id];
                return (
                  <label
                    key={item.id}
                    className={`adm-pf-maker__choice${item.id === design.id ? ' adm-pf-maker__choice--on' : ''}`}
                  >
                    <input
                      type="radio"
                      className="sr-only"
                      name={ids.designs}
                      value={item.id}
                      checked={item.id === design.id}
                      onChange={() => setDesignId(item.id)}
                    />
                    {url ? <img src={url} alt="" /> : <span className="adm-pf-offer__wait" aria-hidden="true" />}
                    <span className="adm-pf-maker__choice-name">{item.name}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {sources.length > 1 ? (
            <fieldset className="adm-pf-maker__group">
              <legend>Surat</legend>
              <div className="adm-pf-maker__photos">
                {sources.map((item, index) => (
                  <label
                    key={item.mediaId}
                    className={`adm-pf-maker__photo${item.mediaId === source?.mediaId ? ' adm-pf-maker__photo--on' : ''}`}
                  >
                    <input
                      type="radio"
                      className="sr-only"
                      name={ids.photos}
                      value={item.mediaId}
                      checked={item.mediaId === source?.mediaId}
                      onChange={() => setSourceId(item.mediaId)}
                    />
                    <img src={item.thumbnailUrl} alt={`${index + 1}-rasm`} loading="lazy" />
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          <div className="adm-pf-maker__group">
            <span id={ids.fit} className="adm-pf-maker__label">
              Surat joylashuvi
            </span>
            <Segmented<PhotoFit> aria-labelledby={ids.fit} options={FIT_OPTIONS} value={fit} onChange={setFit} />
          </div>

          <div className="adm-pf-maker__group">
            <label htmlFor={ids.title} className="adm-pf-maker__label">
              Sarlavha
            </label>
            <Input
              id={ids.title}
              value={texts.title}
              maxLength={BANNER_LIMITS.title}
              placeholder="Mahsulot nomi"
              onChange={(event) => setTexts((current) => ({ ...current, title: event.target.value }))}
            />
          </div>

          <div className="adm-pf-maker__group">
            <label htmlFor={ids.tag} className="adm-pf-maker__label">
              Yorliq
            </label>
            <Input
              id={ids.tag}
              value={texts.tag}
              maxLength={BANNER_LIMITS.tag}
              placeholder="Masalan: Ayollar uchun"
              onChange={(event) => setTexts((current) => ({ ...current, tag: event.target.value }))}
            />
          </div>

          <fieldset className="adm-pf-maker__group">
            <legend id={ids.features}>Afzalliklar</legend>
            <p className="adm-pf-hint">Boʻsh qolgani bannerda chiqmaydi. Sogʻliq haqida vaʼda yozmang.</p>
            {texts.features.map((feature, index) => (
              <div key={index} className="adm-pf-maker__feature">
                <Select<BannerIcon>
                  aria-label={`${index + 1}-afzallik belgisi`}
                  value={feature.icon}
                  popupMatchSelectWidth={false}
                  className="adm-pf-maker__icon"
                  onChange={(icon) => setFeature(index, { icon })}
                  options={BANNER_ICONS.map((icon) => ({
                    value: icon,
                    title: BANNER_ICON_LABELS[icon],
                    label: (
                      <span className="adm-pf-maker__glyph">
                        <IconGlyph icon={icon} />
                        <span className="sr-only">{BANNER_ICON_LABELS[icon]}</span>
                      </span>
                    ),
                  }))}
                />
                <Input
                  aria-label={`${index + 1}-afzallik`}
                  value={feature.text}
                  maxLength={BANNER_LIMITS.feature}
                  placeholder={index === 0 ? 'Masalan: Hajmi 200 ml' : 'Afzallik'}
                  onChange={(event) => setFeature(index, { text: event.target.value })}
                />
              </div>
            ))}
          </fieldset>
        </div>
      </div>
    </Modal>
  );
}
