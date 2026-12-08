import { HolderOutlined } from '@ant-design/icons';
import { Alert, App, Button, Input, Skeleton, Switch } from 'antd';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { BANNER_LIMITS, fetchHomeBlocks, saveHomeBlocks, type HomeBlock, type HomeBlockType } from '@/api/banners';
import { errorMessage, isAbortError } from '@/api/client';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { SortSteps } from './SortSteps';
import { useSortable } from './useSortable';

/** Saytdagi standart sarlavha (admin bo'sh qoldirsa) — apps/web i18n `home.*` */
const DEFAULT_TITLES: Partial<Record<HomeBlockType, { uz: string; ru: string }>> = {
  PROMOTIONS: { uz: 'Aksiyalar', ru: 'Акции' },
  CATEGORIES: { uz: 'Kategoriyalar', ru: 'Категории' },
  NEW_PRODUCTS: { uz: 'Yangi mahsulotlar', ru: 'Новинки' },
  HIT_PRODUCTS: { uz: 'Xit mahsulotlar', ru: 'Хиты продаж' },
};

interface BlockDraft {
  type: HomeBlockType;
  label: string;
  isVisible: boolean;
  titleUz: string;
  titleRu: string;
}

const toDraft = (block: HomeBlock): BlockDraft => ({
  type: block.type,
  label: block.label,
  isVisible: block.isVisible,
  titleUz: block.titleUz ?? '',
  titleRu: block.titleRu ?? '',
});

const toInput = (block: BlockDraft) => ({
  type: block.type,
  isVisible: block.isVisible,
  titleUz: block.titleUz.trim() || null,
  titleRu: block.titleRu.trim() || null,
});

export interface HomeBlocksCardProps {
  /** Hozir saytda ko'rinadigan bannerlar soni (slayder bo'sh bo'lsa ogohlantirish) */
  activeBanners: number | null;
  /** Saqlangan holatda slayder bloki saytda ko'rinadimi (yuklanganda va saqlangach) */
  onSliderVisible?(visible: boolean): void;
}

/**
 * Bosh sahifa bloklari (`/admin/home-blocks`): tartib (sudrab yoki ↑ ↓), saytda ko'rinishi va sarlavhasi (uz/ru,
 * bo'sh — standart nom). Hamma 5 blok bitta so'rov bilan saqlanadi — «Saqlash».
 */
export function HomeBlocksCard({ activeBanners, onSliderVisible }: HomeBlocksCardProps) {
  const { message } = App.useApp();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hintId = useId();
  const [saved, setSaved] = useState<BlockDraft[] | null>(null);
  const [draft, setDraft] = useState<BlockDraft[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [titlesOpen, setTitlesOpen] = useState<HomeBlockType | null>(null);

  const dirty = useMemo(
    () => Boolean(saved && draft) && JSON.stringify(draft!.map(toInput)) !== JSON.stringify(saved!.map(toInput)),
    [saved, draft],
  );
  useUnsavedChangesGuard(dirty);

  // Bannerlar bo'limi bilsin: slayder bloki yashirin bo'lsa bannerlar saytda chiqmaydi
  const sliderVisible = saved ? (saved.find((block) => block.type === 'BANNERS')?.isVisible ?? true) : null;
  useEffect(() => {
    if (sliderVisible !== null) onSliderVisible?.(sliderVisible);
  }, [sliderVisible, onSliderVisible]);

  const fetchBlocks = useCallback(
    (signal?: AbortSignal) =>
      fetchHomeBlocks(signal).then(
        ({ items }) => {
          const blocks = items.map(toDraft);
          setSaved(blocks);
          setDraft(blocks);
        },
        (error: unknown) => {
          if (!isAbortError(error)) setLoadError(errorMessage(error));
        },
      ),
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchBlocks(controller.signal);
    return () => controller.abort();
  }, [fetchBlocks]);

  const retry = () => {
    setLoadError(null);
    void fetchBlocks();
  };

  const types = draft?.map((block) => block.type) ?? [];
  const { drag, announcement, rowRef, handleProps, stepProps, showLineBefore } = useSortable<HomeBlockType>({
    ids: types,
    onReorder: (next) => setDraft((blocks) => next.map((type) => blocks!.find((block) => block.type === type)!)),
    labelOf: (type) => draft?.find((block) => block.type === type)?.label ?? type,
    disabled: saving,
  });

  const update = (type: HomeBlockType, patch: Partial<BlockDraft>) =>
    setDraft((blocks) => blocks!.map((block) => (block.type === type ? { ...block, ...patch } : block)));

  const save = async () => {
    if (!draft) return;
    const tooLong = draft.find(
      (block) =>
        block.titleUz.trim().length > BANNER_LIMITS.blockTitle ||
        block.titleRu.trim().length > BANNER_LIMITS.blockTitle,
    );
    if (tooLong) {
      setSaveError(`«${tooLong.label}» sarlavhasi koʻpi bilan ${BANNER_LIMITS.blockTitle} belgi`);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const { items } = await saveHomeBlocks(draft.map(toInput));
      const blocks = items.map(toDraft);
      setSaved(blocks);
      setDraft(blocks);
      message.success('Bosh sahifa bloklari saqlandi. Saytda 1 daqiqa ichida koʻrinadi');
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const visibleCount = draft?.filter((block) => block.isVisible).length ?? 0;
  const bannersVisible = draft?.some((block) => block.type === 'BANNERS' && block.isVisible) ?? false;

  return (
    <section className="adm-card adm-bnr-card" aria-labelledby={headingId}>
      <div className="adm-bnr-card__head">
        <h2 id={headingId} className="adm-card-title" ref={headingRef} tabIndex={-1}>
          Bosh sahifa bloklari
        </h2>
        <span className="adm-bnr-card__hint">Yuqoridan pastga, saytdagi tartibda</span>
      </div>
      {loadError ? (
        <Alert
          type="error"
          showIcon
          title={`Bloklar yuklanmadi: ${loadError}`}
          action={
            <Button size="small" onClick={retry}>
              Qayta urinish
            </Button>
          }
        />
      ) : !draft ? (
        <Skeleton active paragraph={{ rows: 4 }} title={false} />
      ) : (
        <>
          <p id={hintId} className="sr-only">
            Tartibni oʻzgartirish: «Yuqoriga» / «Pastga» tugmalari, tutqichni sudrash yoki tutqichda klaviaturaning ↑ ↓
            tugmalari, keyin «Saqlash».
          </p>
          <ol
            className={`adm-bnr-blocks${drag ? ' adm-bnr-list--dragging' : ''}`}
            aria-label="Bosh sahifa bloklari tartibi"
          >
            {draft.map((block, index) => {
              const defaults = DEFAULT_TITLES[block.type];
              const open = titlesOpen === block.type;
              const titleId = `home-block-${block.type}`;
              return (
                <li
                  key={block.type}
                  ref={rowRef(block.type)}
                  className={[
                    'adm-bnr-block',
                    block.isVisible ? '' : 'adm-bnr-block--hidden',
                    drag?.id === block.type ? 'adm-bnr-row--dragged' : '',
                    showLineBefore(index) ? 'adm-bnr-row--drop-before' : '',
                    index === draft.length - 1 && showLineBefore(draft.length) ? 'adm-bnr-row--drop-after' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="adm-bnr-block__row">
                    <button
                      type="button"
                      className="adm-bnr-handle"
                      aria-label={`Tartibni oʻzgartirish: ${block.label}, ${index + 1}-oʻrin`}
                      aria-describedby={hintId}
                      disabled={saving}
                      {...handleProps(block.type)}
                    >
                      <HolderOutlined aria-hidden="true" />
                    </button>
                    <SortSteps
                      label={block.label}
                      index={index}
                      count={draft.length}
                      disabled={saving}
                      up={stepProps(block.type, 'up')}
                      down={stepProps(block.type, 'down')}
                    />
                    <span className="adm-bnr-block__index" aria-hidden="true">
                      {index + 1}
                    </span>
                    <span className="adm-bnr-block__name" id={titleId}>
                      {block.label}
                      {block.titleUz.trim() ? (
                        <span className="adm-bnr-block__custom">«{block.titleUz.trim()}»</span>
                      ) : null}
                    </span>
                    {defaults ? (
                      <Button
                        type="link"
                        className="adm-bnr-block__titles-toggle"
                        aria-label={`Sarlavha: ${block.label}`}
                        aria-expanded={open}
                        aria-controls={`${titleId}-titles`}
                        onClick={() => setTitlesOpen(open ? null : block.type)}
                      >
                        Sarlavha
                      </Button>
                    ) : null}
                    <label className="adm-bnr-block__switch">
                      <Switch
                        checked={block.isVisible}
                        onChange={(checked) => update(block.type, { isVisible: checked })}
                        disabled={saving}
                        aria-label={`Saytda koʻrsatish: ${block.label}`}
                      />
                      <span aria-hidden="true">{block.isVisible ? 'Koʻrinadi' : 'Yashirin'}</span>
                    </label>
                  </div>
                  {defaults && open ? (
                    <div className="adm-bnr-block__titles" id={`${titleId}-titles`}>
                      <label htmlFor={`${titleId}-uz`}>
                        <span>Sarlavha (UZ)</span>
                        <Input
                          id={`${titleId}-uz`}
                          value={block.titleUz}
                          onChange={(event) => update(block.type, { titleUz: event.target.value })}
                          placeholder={defaults.uz}
                          maxLength={BANNER_LIMITS.blockTitle + 10}
                          disabled={saving}
                        />
                      </label>
                      <label htmlFor={`${titleId}-ru`}>
                        <span>Sarlavha (RU)</span>
                        <Input
                          id={`${titleId}-ru`}
                          value={block.titleRu}
                          onChange={(event) => update(block.type, { titleRu: event.target.value })}
                          placeholder={block.titleUz.trim() || defaults.ru}
                          maxLength={BANNER_LIMITS.blockTitle + 10}
                          disabled={saving}
                          lang="ru"
                        />
                      </label>
                      <p className="adm-bnr-hint adm-bnr-hint--tight">
                        Boʻsh — standart nom («{defaults.uz}» / «{defaults.ru}»).
                        {block.titleUz.trim() && !block.titleRu.trim()
                          ? ' Ruscha boʻlmasa, rus tilidagi saytda oʻzbekchasi chiqadi.'
                          : ''}
                        {!block.titleUz.trim() && block.titleRu.trim()
                          ? ' Ruscha sarlavha faqat oʻzbekchasi bilan ishlaydi — hozir standart nom chiqadi.'
                          : ''}
                      </p>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>
          {bannersVisible && activeBanners === 0 ? (
            <Alert
              type="info"
              role="status"
              showIcon
              className="adm-bnr-alert"
              title="Hozir faol banner yoʻq — slayder saytda chiqmaydi, bosh sahifa keyingi blokdan boshlanadi"
            />
          ) : null}
          {visibleCount === 0 ? (
            <Alert
              type="warning"
              role="status"
              showIcon
              className="adm-bnr-alert"
              title="Hamma bloklar yashirilgan — bosh sahifada faqat afzalliklar qoladi"
            />
          ) : null}
          {saveError ? (
            <Alert type="error" showIcon role="alert" className="adm-bnr-alert" title={`Saqlanmadi: ${saveError}`} />
          ) : null}
          <div className="adm-bnr-actions">
            <Button type="primary" onClick={() => void save()} loading={saving} disabled={!dirty}>
              Saqlash
            </Button>
            {dirty ? (
              <Button
                onClick={() => {
                  setDraft(saved);
                  // Tugma o'zi yo'qoladi — fokus karta sarlavhasiga
                  headingRef.current?.focus();
                }}
                disabled={saving}
              >
                Bekor qilish
              </Button>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
