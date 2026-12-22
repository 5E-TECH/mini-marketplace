import { App, Button, Dropdown, type MenuProps } from 'antd';
import { useEffect, useId, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import { IMAGE_TYPES_TEXT, imageFileProblem, MEDIA_LIMITS, formatFileSize, uploadMedia } from '@/api/media';
import { useMediaQuery, TOUCH_QUERY } from '@/hooks/useMediaQuery';
import { BannerMaker, BannerOffer, type BannerSource } from './banner/BannerMaker';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  DotsIcon,
  RetryIcon,
  SparkIcon,
  StarIcon,
  TrashIcon,
  UploadIcon,
} from './icons';
import { LIMITS, type FormImage } from './values';

/** Bir vaqtda yuklanadigan fayllar (mobil internetni bo'g'masin) */
const PARALLEL_UPLOADS = 3;
/** Ichki sudrash (tartiblash) — fayl tashlashdan farqlash uchun */
const DRAG_TYPE = 'application/x-nafis-image';

type UploadState = 'queued' | 'uploading' | 'done' | 'error';

interface Upload {
  key: string;
  file: File;
  preview: string | null;
  progress: number;
  state: UploadState;
  error?: string;
  /** Tarmoq/server xatosi — qayta urinsa bo'ladi; tur/hajm xatosi — yo'q */
  retryable: boolean;
  image?: FormImage;
}

export interface UploadsSummary {
  /** Navbatda, yuklanayotgan yoki hali ro'yxatga qo'shilmagan */
  pending: number;
  failed: number;
}

interface ImagesFieldProps {
  value?: FormImage[];
  onChange?(value: FormImage[]): void;
  id?: string;
  onUploadsChange?(summary: UploadsSummary): void;
  /** Banner sarlavhasi shundan olinadi (admin oynada o'zgartiradi) */
  productName?: string;
  /** Form.Item beradi: maydon xatosi (`…_help`) va holati — guruhga ulanadi */
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
}

let uploadSeq = 0;

const previewOf = (file: File) => {
  try {
    return URL.createObjectURL(file);
  } catch {
    return null;
  }
};

const revoke = (upload: Upload) => {
  if (upload.preview) URL.revokeObjectURL(upload.preview);
};

/** Server xatosi → fayl ostidagi matn: ««kurtka.jpg» — 18,2 MB. Rasm ko'pi bilan 15 MB …» */
function uploadError(error: unknown): { message: string; retryable: boolean } {
  if (error instanceof ApiError) {
    // Fayl turi, hajmi yoki buzilgan rasm — qayta yuborish yordam bermaydi
    const permanent = [400, 413, 415].includes(error.status);
    return { message: error.message, retryable: !permanent };
  }
  return { message: errorMessage(error), retryable: true };
}

/**
 * Mahsulot rasmlari (TC3): sudrab tashlash yoki tanlash (telefonda — kamera yoki galereya), 10 tagacha,
 * tartibni sudrab yoki tugmalar bilan almashtirish, birinchisi — asosiy. Har fayl alohida yuklanadi: foizi,
 * o'z xatosi (tur, hajm, tarmoq) va «Qayta urinish». Yuklangan rasmlar tanlangan tartibda qo'shiladi.
 */
export function ImagesField({
  value = [],
  onChange,
  id,
  onUploadsChange,
  productName = '',
  'aria-describedby': describedBy,
}: ImagesFieldProps) {
  const { message } = App.useApp();
  const touch = useMediaQuery(TOUCH_QUERY);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLUListElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const controllers = useRef(new Map<string, AbortController>());
  // Yuklashlar ro'yxati va rasmlar — ref'da ham: yuklash tugashi asinxron (bir vaqtda tugagan ikki fayl bir-birini
  // bosib ketmasin). Ro'yxat faqat `apply` orqali o'zgaradi.
  const uploadsRef = useRef<Upload[]>([]);
  const valueRef = useRef(value);
  // Banner: shu sahifada yuklangan fayllar (banner ularni internetsiz chizadi), shu yerda yasalgan bannerlar
  // (keyingi bannerga surat sifatida taklif qilinmaydi) va yuklangandan keyingi taklif — bir marta
  const [localFiles, setLocalFiles] = useState<ReadonlyMap<number, File>>(() => new Map());
  const bannerIds = useRef(new Set<number>());
  const offered = useRef(false);
  const [offerId, setOfferId] = useState<number | null>(null);
  const [maker, setMaker] = useState<{
    key: number;
    open: boolean;
    sourceId: number | null;
    designId: string | null;
  } | null>(null);
  const [bannerBusy, setBannerBusy] = useState(false);
  // Banner yuklanmadi (oyna ochiq, xato ko'rsatilgan): forma uni yuklanmagan rasm deb biladi — navbatdagi saqlash
  // «Ularsiz saqlaysizmi?» deb so'raydi
  const [bannerFailed, setBannerFailed] = useState(false);
  const bannerButtonRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    valueRef.current = value;
  }, [value]);

  const rememberFile = (mediaId: number, file: File) => setLocalFiles((current) => new Map(current).set(mediaId, file));

  const commit = (next: FormImage[]) => {
    valueRef.current = next;
    onChange?.(next);
  };

  // Sahifadan chiqilsa — yuklanayotganlar to'xtaydi, oldindan ko'rish manzillari bo'shatiladi
  useEffect(() => {
    const active = controllers.current;
    return () => {
      for (const controller of active.values()) controller.abort();
      for (const upload of uploadsRef.current) revoke(upload);
    };
  }, []);

  /**
   * Ro'yxatni yangilash: tayyor bo'lganlar tanlangan tartibda rasmlarga qo'shiladi (oldidagi fayl hali yuklanayotgan
   * bo'lsa — kutadi), navbatdagilar bir vaqtda PARALLEL_UPLOADS tadan boshlanadi.
   */
  const apply = (list: Upload[]) => {
    const ready: Upload[] = [];
    for (const upload of list) {
      if (upload.state === 'queued' || upload.state === 'uploading') break;
      if (upload.state === 'done') ready.push(upload);
    }
    let next = list;
    if (ready.length) {
      // Orada rasmlar ro'yxati tashqaridan ko'paygan bo'lsa (qoralama tiklandi va h.k.) — sig'maganlari jim
      // yo'qolmaydi: xato bilan qoladi
      let free = Math.max(0, LIMITS.images - valueRef.current.length);
      const added: FormImage[] = [];
      const overflow = new Set<string>();
      for (const upload of ready) {
        if (!upload.image) continue;
        if (free > 0) {
          added.push(upload.image);
          free -= 1;
        } else overflow.add(upload.key);
      }
      if (added.length) commit([...valueRef.current, ...added]);
      // Birinchi yuklangan suratdan bannerlar taklif qilinadi (sahifada bir marta; yopilsa — «Banner yasash» tugmasi)
      const first = added[0];
      if (first && !offered.current) {
        offered.current = true;
        setOfferId(first.mediaId);
      }
      const keys = new Set(ready.filter((upload) => !overflow.has(upload.key)).map((upload) => upload.key));
      for (const upload of ready) if (keys.has(upload.key)) revoke(upload);
      next = next
        .filter((upload) => !keys.has(upload.key))
        .map((upload) =>
          overflow.has(upload.key)
            ? {
                ...upload,
                state: 'error' as const,
                error: `Koʻpi bilan ${LIMITS.images} ta rasm — bu rasm qoʻshilmadi`,
                retryable: false,
              }
            : upload,
        );
      if (added.length) setAnnouncement(added.length === 1 ? 'Rasm yuklandi' : `${added.length} ta rasm yuklandi`);
      if (overflow.size) {
        void message.warning(`Koʻpi bilan ${LIMITS.images} ta rasm: ${overflow.size} tasi qoʻshilmadi`, 6);
      }
    }
    const active = next.filter((upload) => upload.state === 'uploading').length;
    const starting = next
      .filter((upload) => upload.state === 'queued')
      .slice(0, Math.max(0, PARALLEL_UPLOADS - active));
    if (starting.length) {
      const keys = new Set(starting.map((upload) => upload.key));
      next = next.map((upload) =>
        keys.has(upload.key) ? { ...upload, state: 'uploading' as const, progress: 0, error: undefined } : upload,
      );
    }
    uploadsRef.current = next;
    setUploads(next);
    for (const upload of starting) send(upload);
  };

  const update = (key: string, patch: Partial<Upload>) =>
    apply(uploadsRef.current.map((upload) => (upload.key === key ? { ...upload, ...patch } : upload)));

  function send(upload: Upload) {
    const controller = new AbortController();
    controllers.current.set(upload.key, controller);
    uploadMedia([upload.file], {
      signal: controller.signal,
      onProgress: (fraction) => update(upload.key, { progress: fraction }),
    }).then(
      ([media]) => {
        controllers.current.delete(upload.key);
        if (media) rememberFile(media.id, upload.file);
        if (!media) {
          update(upload.key, { state: 'error', error: 'Server javob bermadi', retryable: true });
          return;
        }
        update(upload.key, {
          state: 'done',
          progress: 1,
          image: { mediaId: media.id, url: media.url, thumbnailUrl: null, altUz: null, altRu: null },
        });
      },
      (error: unknown) => {
        controllers.current.delete(upload.key);
        if (isAbortError(error)) return;
        const problem = uploadError(error);
        update(upload.key, { state: 'error', error: problem.message, retryable: problem.retryable });
      },
    );
  }

  const pending = uploads.filter((upload) => upload.state !== 'error').length;
  const failed = uploads.length - pending;
  // Banner yuklanayotganda ham forma kutadi
  const waiting = pending + (bannerBusy ? 1 : 0);
  const notUploaded = failed + (bannerFailed ? 1 : 0);
  useEffect(() => {
    onUploadsChange?.({ pending: waiting, failed: notUploaded });
  }, [waiting, notUploaded, onUploadsChange]);

  const room = LIMITS.images - value.length - pending;

  // --- banner --------------------------------------------------------------------

  const bannerSources: BannerSource[] = value.map((image) => ({
    mediaId: image.mediaId,
    url: image.url,
    thumbnailUrl: image.thumbnailUrl ?? image.url,
    file: localFiles.get(image.mediaId),
  }));
  // Galereyada joy bo'lmasa taklif ko'rinmaydi (bosilsa — qo'shib bo'lmaydigan oyna); rasm o'chirilsa — qaytadi
  const offerSource =
    offerId === null || room <= 0 ? undefined : bannerSources.find((source) => source.mediaId === offerId);
  /** Banner qo'shib bo'lmaydi: sababi (oynada yoziladi) */
  const bannerFull =
    room > 0
      ? null
      : value.length >= LIMITS.images
        ? `Galereyada ${LIMITS.images} ta rasm bor`
        : 'Yuklanayotgan rasmlar bilan galereya toʻladi';

  /**
   * Taklif yopilsa yoki oyna taklifdan ochilgan bo'lsa — bosilgan tugma DOM'dan ketgan: fokus «Banner yasash»ga
   * (u ham bo'lmasa — rasmlar guruhiga), yo'qolib qolmasin
   */
  const refocusBanner = () =>
    window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected) return;
      (bannerButtonRef.current ?? boxRef.current)?.focus();
    });

  const openMaker = (sourceId: number | null, designId: string | null = null) => {
    setOfferId(null);
    setMaker({ key: Date.now(), open: true, sourceId, designId });
  };

  /** «Banner yasash»: surat — galereyadagi birinchi oddiy rasm (shu yerda yasalgan banner emas) */
  const defaultSourceId = () =>
    (value.find((image) => !bannerIds.current.has(image.mediaId)) ?? value[0])?.mediaId ?? null;

  /** Tayyor banner: yuklanadi va galereyaning boshiga (asosiy rasm) qo'yiladi, surat o'z o'rnida qoladi */
  const addBanner = async (file: File, signal: AbortSignal) => {
    setBannerBusy(true);
    setBannerFailed(false);
    try {
      const [media] = await uploadMedia([file], { signal });
      if (!media) throw new Error('Server javob bermadi');
      if (valueRef.current.length >= LIMITS.images) {
        throw new Error(`Koʻpi bilan ${LIMITS.images} ta rasm — avval bittasini olib tashlang`);
      }
      rememberFile(media.id, file);
      bannerIds.current.add(media.id);
      commit([
        { mediaId: media.id, url: media.url, thumbnailUrl: null, altUz: null, altRu: null },
        ...valueRef.current,
      ]);
      setAnnouncement('Banner qoʻshildi va asosiy rasm qilindi');
    } catch (error) {
      if (!isAbortError(error)) setBannerFailed(true);
      throw error;
    } finally {
      setBannerBusy(false);
    }
  };

  const addFiles = (files: File[]) => {
    if (!files.length) return;
    const valid: File[] = [];
    const rejected: Upload[] = [];
    for (const file of files) {
      const problem = imageFileProblem(file);
      if (problem) {
        rejected.push({
          key: `u${++uploadSeq}`,
          file,
          preview: null,
          progress: 0,
          state: 'error',
          error: problem,
          retryable: false,
        });
      } else valid.push(file);
    }
    const accepted = valid.slice(0, Math.max(0, room));
    const skipped = valid.length - accepted.length;
    // «Rasm qoʻshish» tugmasi galereya to'lgach yo'qoladi — fokus rasmlar guruhiga o'tadi (yo'qolmasin)
    if (document.activeElement === addRef.current && room - accepted.length <= 0) {
      window.requestAnimationFrame(() => boxRef.current?.focus());
    }
    if (skipped > 0) {
      void message.warning(
        `Koʻpi bilan ${LIMITS.images} ta rasm. ${accepted.length ? `${accepted.length} tasi qoʻshildi, ` : ''}${skipped} tasi qoʻshilmadi`,
        6,
      );
    }
    const queued: Upload[] = accepted.map((file) => ({
      key: `u${++uploadSeq}`,
      file,
      preview: previewOf(file),
      progress: 0,
      state: 'queued',
      retryable: true,
    }));
    apply([...uploadsRef.current, ...queued, ...rejected]);
    if (queued.length) setAnnouncement(`${queued.length} ta rasm yuklanmoqda`);
  };

  /** Katak o'chgach fokus o'rniga kelganiga (yoki «Rasm qoʻshish»ga, hech biri qolmasa — guruhga) */
  const focusCell = (index: number) =>
    window.requestAnimationFrame(() => {
      const cells = gridRef.current?.querySelectorAll<HTMLElement>('.adm-pf-cell');
      const cell = cells?.length ? cells[Math.min(index, cells.length - 1)] : undefined;
      (cell?.querySelector<HTMLElement>('button:not(:disabled)') ?? boxRef.current)?.focus();
    });

  const uploadCell = (upload: Upload) => gridRef.current?.querySelector(`[data-upload-key="${upload.key}"]`);

  const retry = (upload: Upload) => {
    if (room <= 0) {
      void message.warning(`Koʻpi bilan ${LIMITS.images} ta rasm. Avval bittasini olib tashlang`);
      return;
    }
    update(upload.key, { state: 'queued', progress: 0, error: undefined });
    // Xato tugmalari yuklash ko'rinishiga almashadi — fokus o'sha katakdagi «bekor qilish»ga
    window.requestAnimationFrame(() => uploadCell(upload)?.querySelector<HTMLElement>('button')?.focus());
  };

  const dismiss = (upload: Upload) => {
    controllers.current.get(upload.key)?.abort();
    controllers.current.delete(upload.key);
    revoke(upload);
    const cell = uploadCell(upload);
    const focused = Boolean(cell?.contains(document.activeElement));
    const index = cell ? [...(gridRef.current?.children ?? [])].indexOf(cell) : -1;
    apply(uploadsRef.current.filter((item) => item.key !== upload.key));
    if (focused && index >= 0) focusCell(index);
  };

  /** Tugma bilan surilganda fokus o'sha rasmning o'sha tugmasida qoladi (chetga yetsa — rasmning birinchi tugmasi) */
  const keepFocus = (mediaId: number, action: string) =>
    window.requestAnimationFrame(() => {
      const tile = gridRef.current?.querySelector(`[data-media-id="${mediaId}"]`);
      const button =
        tile?.querySelector<HTMLButtonElement>(`[data-action="${action}"]:not(:disabled)`) ??
        tile?.querySelector<HTMLButtonElement>('button:not(:disabled)');
      button?.focus();
    });

  const move = (from: number, to: number, action?: string) => {
    if (from === to || to < 0 || to >= value.length) return;
    const next = [...value];
    const [item] = next.splice(from, 1);
    if (!item) return;
    next.splice(to, 0, item);
    commit(next);
    if (action) keepFocus(item.mediaId, action);
    setAnnouncement(to === 0 ? `${from + 1}-rasm asosiy qilindi` : `${from + 1}-rasm ${to + 1}-oʻringa koʻchirildi`);
  };

  const remove = (index: number) => {
    commit(value.filter((_, position) => position !== index));
    setAnnouncement(
      index === 0 && value.length > 1 ? 'Asosiy rasm olib tashlandi, keyingisi asosiy boʻldi' : 'Rasm olib tashlandi',
    );
    // Fokus yo'qolmasin: o'rniga kelgan rasm (yoki «Rasm qo'shish»)
    focusCell(index);
  };

  // --- sudrash -------------------------------------------------------------------

  const isFileDrag = (event: DragEvent) => [...event.dataTransfer.types].includes('Files');
  const isTileDrag = (event: DragEvent) => [...event.dataTransfer.types].includes(DRAG_TYPE);

  const onZoneDragOver = (event: DragEvent) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = room > 0 ? 'copy' : 'none';
    setDragOver(true);
  };

  const onZoneDrop = (event: DragEvent) => {
    setDragOver(false);
    if (!isFileDrag(event)) return;
    event.preventDefault();
    addFiles([...event.dataTransfer.files]);
  };

  const onTileDragOver = (event: DragEvent, index: number) => {
    if (!isTileDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropAt(index);
  };

  const onTileDrop = (event: DragEvent, index: number) => {
    if (!isTileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const from = Number(event.dataTransfer.getData(DRAG_TYPE));
    setDragFrom(null);
    setDropAt(null);
    if (Number.isInteger(from)) move(from, index);
  };

  /** Sensorli ekrandagi rasm menyusi */
  const tileMenu = (index: number): MenuProps['items'] => [
    ...(index > 0 ? [{ key: 'main', label: 'Asosiy qilish', icon: <StarIcon size={16} /> }] : []),
    { key: 'left', label: 'Chapga surish', icon: <ArrowLeftIcon size={16} />, disabled: index === 0 },
    { key: 'right', label: 'Oʻngga surish', icon: <ArrowRightIcon size={16} />, disabled: index === value.length - 1 },
    { type: 'divider' as const },
    { key: 'remove', label: 'Olib tashlash', icon: <TrashIcon size={16} />, danger: true },
  ];

  /** Klaviatura: rasm tugmasida Alt + ← / → — tartibni o'zgartirish */
  const onTileKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!event.altKey) return;
    const action = event.currentTarget.dataset.action ?? 'left';
    if (event.key === 'ArrowLeft') move(index, index - 1, action);
    else if (event.key === 'ArrowRight') move(index, index + 1, action);
    else return;
    event.preventDefault();
  };

  return (
    <>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- sudrab tashlash sichqoncha uchun qo'shimcha; klaviatura va ekran o'quvchida xuddi shu ish «Rasm qoʻshish» tugmasi bilan */}
      <div
        ref={boxRef}
        id={id}
        tabIndex={-1}
        role="group"
        aria-label="Rasmlar"
        className={`adm-pf-images${dragOver ? ' adm-pf-images--over' : ''}${touch ? ' adm-pf-images--touch' : ''}`}
        onDragOver={onZoneDragOver}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false);
        }}
        onDrop={onZoneDrop}
        aria-describedby={describedBy ? `${describedBy} ${hintId}` : hintId}
      >
        <ul ref={gridRef} className="adm-pf-images__grid" aria-label="Rasmlar tartibi">
          {value.map((image, index) => (
            <li key={image.mediaId} className="adm-pf-cell" data-media-id={image.mediaId}>
              <div
                className={[
                  'adm-pf-tile',
                  index === 0 ? 'adm-pf-tile--main' : '',
                  dragFrom === index ? 'adm-pf-tile--dragging' : '',
                  dropAt === index && dragFrom !== index ? 'adm-pf-tile--drop' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                draggable={!touch}
                onDragStart={(event) => {
                  event.dataTransfer.setData(DRAG_TYPE, String(index));
                  event.dataTransfer.effectAllowed = 'move';
                  setDragFrom(index);
                }}
                onDragEnd={() => {
                  setDragFrom(null);
                  setDropAt(null);
                }}
                onDragOver={(event) => onTileDragOver(event, index)}
                onDrop={(event) => onTileDrop(event, index)}
              >
                <img
                  className="adm-pf-tile__img"
                  src={image.thumbnailUrl ?? image.url}
                  alt={index === 0 ? 'Asosiy rasm' : `${index + 1}-rasm`}
                  draggable={false}
                  loading="lazy"
                  decoding="async"
                />
                {index === 0 ? <span className="adm-pf-tile__badge">Asosiy</span> : null}
                {touch ? (
                  // Sensorli ekran: 4 ta kichik tugma o'rniga bitta 44 px tugma va menyu (barmoq bilan adashmasin)
                  <span className="adm-pf-tile__actions">
                    <Dropdown
                      trigger={['click']}
                      placement="bottomRight"
                      menu={{
                        items: tileMenu(index),
                        onClick: ({ key }) => {
                          if (key === 'remove') remove(index);
                          else if (key === 'main') move(index, 0, 'more');
                          else move(index, key === 'left' ? index - 1 : index + 1, 'more');
                        },
                      }}
                    >
                      <button type="button" data-action="more" aria-label={`${index + 1}-rasm amallari`}>
                        <DotsIcon size={20} />
                      </button>
                    </Dropdown>
                  </span>
                ) : (
                  <span className="adm-pf-tile__actions" role="group" aria-label={`${index + 1}-rasm`}>
                    {index > 0 ? (
                      <button
                        type="button"
                        data-action="main"
                        title="Asosiy qilish"
                        aria-label={`${index + 1}-rasmni asosiy qilish`}
                        onClick={() => move(index, 0, 'left')}
                        onKeyDown={(event) => onTileKeyDown(event, index)}
                      >
                        <StarIcon size={16} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      data-action="left"
                      title="Chapga"
                      aria-label={`${index + 1}-rasmni chapga surish`}
                      disabled={index === 0}
                      onClick={() => move(index, index - 1, 'left')}
                      onKeyDown={(event) => onTileKeyDown(event, index)}
                    >
                      <ArrowLeftIcon size={16} />
                    </button>
                    <button
                      type="button"
                      data-action="right"
                      title="Oʻngga"
                      aria-label={`${index + 1}-rasmni oʻngga surish`}
                      disabled={index === value.length - 1}
                      onClick={() => move(index, index + 1, 'right')}
                      onKeyDown={(event) => onTileKeyDown(event, index)}
                    >
                      <ArrowRightIcon size={16} />
                    </button>
                    <button
                      type="button"
                      data-action="remove"
                      title="Olib tashlash"
                      aria-label={`${index + 1}-rasmni olib tashlash`}
                      onClick={() => remove(index)}
                      onKeyDown={(event) => onTileKeyDown(event, index)}
                    >
                      <TrashIcon size={16} />
                    </button>
                  </span>
                )}
              </div>
            </li>
          ))}

          {uploads.map((upload) => (
            <li key={upload.key} className="adm-pf-cell" data-upload-key={upload.key}>
              <div
                className={`adm-pf-tile adm-pf-tile--upload${upload.state === 'error' ? ' adm-pf-tile--error' : ''}`}
              >
                {upload.preview ? <img className="adm-pf-tile__img" src={upload.preview} alt="" /> : null}
                {upload.state === 'error' ? (
                  <span className="adm-pf-tile__problem" role="alert">
                    <span className="adm-pf-tile__name">{upload.file.name}</span>
                    <span className="adm-pf-tile__message" title={upload.error}>
                      {upload.error}
                    </span>
                    {/* Ikonka tugmalar yonma-yon — 150 px katakka sig'adi (matnli ikki tugma ichki aylantirishni talab qilardi) */}
                    <span className="adm-pf-tile__buttons">
                      {upload.retryable ? (
                        <Button
                          size="small"
                          icon={<RetryIcon size={16} />}
                          title="Qayta urinish"
                          aria-label={`${upload.file.name} — qayta urinish`}
                          onClick={() => retry(upload)}
                        />
                      ) : null}
                      <Button
                        size="small"
                        type="text"
                        icon={<TrashIcon size={16} />}
                        title="Olib tashlash"
                        aria-label={`${upload.file.name} — olib tashlash`}
                        onClick={() => dismiss(upload)}
                      />
                    </span>
                  </span>
                ) : (
                  <span className="adm-pf-tile__progress">
                    <span className="adm-pf-tile__name">{upload.file.name}</span>
                    <span
                      className="adm-pf-tile__bar"
                      role="progressbar"
                      aria-label={`${upload.file.name} yuklanmoqda`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(upload.progress * 100)}
                    >
                      <span style={{ width: `${Math.round(upload.progress * 100)}%` }} />
                    </span>
                    <span className="adm-pf-tile__percent">
                      {upload.state === 'queued' ? 'Navbatda' : `${Math.round(upload.progress * 100)}%`}
                    </span>
                    <button
                      type="button"
                      className="adm-pf-tile__cancel"
                      aria-label={`${upload.file.name} — yuklashni bekor qilish`}
                      title="Bekor qilish"
                      onClick={() => dismiss(upload)}
                    >
                      <TrashIcon size={14} />
                    </button>
                  </span>
                )}
              </div>
            </li>
          ))}

          {room > 0 ? (
            <li className="adm-pf-cell">
              <button
                ref={addRef}
                type="button"
                className="adm-pf-tile adm-pf-tile--add"
                onClick={() => inputRef.current?.click()}
              >
                <UploadIcon size={20} />
                <span>Rasm qoʻshish</span>
              </button>
            </li>
          ) : null}
        </ul>

        <p id={hintId} className="adm-pf-hint">
          {touch
            ? `Kamera yoki galereyadan. ${IMAGE_TYPES_TEXT}, ${formatFileSize(MEDIA_LIMITS.imageBytes)} gacha. Tartib va asosiy rasm — rasmdagi «⋯» tugmasida.`
            : `Fayllarni shu yerga sudrab tashlang. ${IMAGE_TYPES_TEXT}, ${formatFileSize(MEDIA_LIMITS.imageBytes)} gacha. Tartib: rasmni sudrang yoki Alt + ← / →.`}
        </p>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            addFiles([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
        />
        {value.length && !offerSource ? (
          <div className="adm-pf-images__tools">
            <Button
              ref={bannerButtonRef}
              size="small"
              icon={<SparkIcon size={16} />}
              onClick={() => openMaker(defaultSourceId())}
            >
              Banner yasash
            </Button>
          </div>
        ) : null}
        <span className="sr-only" role="status" aria-live="polite">
          {announcement}
        </span>
      </div>

      {offerSource ? (
        <BannerOffer
          source={offerSource}
          productName={productName}
          onPick={(designId) => openMaker(offerSource.mediaId, designId)}
          onDismiss={() => {
            setOfferId(null);
            refocusBanner();
          }}
        />
      ) : null}

      {maker ? (
        <BannerMaker
          key={maker.key}
          open={maker.open}
          sources={bannerSources}
          initialSourceId={maker.sourceId}
          initialDesignId={maker.designId}
          productName={productName}
          full={bannerFull}
          onAdd={addBanner}
          onClose={() => {
            setBannerFailed(false);
            setMaker((current) => (current ? { ...current, open: false } : current));
          }}
          afterClose={() => {
            setMaker((current) => (current && !current.open ? null : current));
            refocusBanner();
          }}
        />
      ) : null}
    </>
  );
}
