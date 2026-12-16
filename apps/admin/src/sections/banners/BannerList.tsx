import { HolderOutlined } from '@ant-design/icons';
import { useId } from 'react';
import { Link } from 'react-router';
import type { Banner, BannerWarning } from '@/api/banners';
import { TARGET_LABEL } from './banner-form';
import { BannerPreview } from './BannerPreview';
import { bannerEditPath } from './paths';
import { SortSteps } from './SortSteps';
import { StateBadge } from './StateBadge';
import { bannerStateOf, formatPeriod } from './time';
import { useSortable } from './useSortable';

/** Ro'yxatdagi qisqa ogohlantirishlar (to'liq matni — `title`) */
const WARNING_SHORT: Record<string, string> = {
  DESKTOP_IMAGE_SMALL: 'Rasm kichik',
  NO_MOBILE_IMAGE: 'Mobil rasm yoʻq',
  RU_MISSING: 'Ruscha yoʻq',
  TARGET_MISSING: 'Manzil yoʻq',
  TARGET_HIDDEN: 'Kategoriya yashirin',
};

export interface BannerListProps {
  banners: Banner[];
  selectedId: number | null;
  onReorder(ids: number[]): void;
  /** Tartib saqlanmoqda / saqlandi (aria-live ham) */
  orderStatus: string;
  now: number;
}

function targetText(banner: Banner): string {
  if (!banner.target.path) return 'hech qayerga olib bormaydi';
  const name = banner.target.name ?? banner.target.path;
  return banner.targetType === 'URL' ? name : `${TARGET_LABEL[banner.targetType]}: ${name}`;
}

function Warnings({ warnings }: { warnings: BannerWarning[] }) {
  if (!warnings.length) return null;
  return (
    <ul className="adm-bnr-warnings" aria-label="Ogohlantirishlar">
      {warnings.map((warning) => (
        <li key={warning.code} title={warning.message}>
          <span aria-hidden="true">{WARNING_SHORT[warning.code] ?? warning.message}</span>
          <span className="sr-only">{warning.message}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Slayder bannerlari saytdagi tartibda. Tutqich bilan sudrab (sichqoncha, barmoq) yoki tutqich fokusda ↑ ↓ bilan
 * tartiblanadi — darhol saqlanadi. Qator: ko'rinish, nom, manzil, muddat va tillar, holat, tahrirlash.
 */
export function BannerList({ banners, selectedId, onReorder, orderStatus, now }: BannerListProps) {
  const hintId = useId();
  const ids = banners.map((banner) => banner.id);
  const titleOf = (id: number) => banners.find((banner) => banner.id === id)?.titleUz ?? '';
  const { drag, announcement, rowRef, handleProps, stepProps, showLineBefore } = useSortable({
    ids,
    onReorder: (next) => onReorder(next),
    labelOf: titleOf,
  });
  const sortable = banners.length > 1;

  return (
    <>
      <p id={hintId} className="sr-only">
        Tartibni oʻzgartirish: «Yuqoriga» / «Pastga» tugmalari, tutqichni sudrash yoki tutqichda klaviaturaning ↑ ↓
        tugmalari. Tartib darhol saqlanadi.
      </p>
      <ol
        className={`adm-bnr-list${drag ? ' adm-bnr-list--dragging' : ''}`}
        aria-label="Slayder bannerlari, saytdagi tartibda"
      >
        {banners.map((banner, index) => {
          const state = bannerStateOf(
            { isActive: banner.isActive, startsAt: banner.startsAtLocal, endsAt: banner.endsAtLocal },
            now,
          );
          const handle = handleProps(banner.id);
          return (
            <li
              key={banner.id}
              ref={rowRef(banner.id)}
              data-banner-id={banner.id}
              className={[
                'adm-bnr-row',
                banner.id === selectedId ? 'adm-bnr-row--selected' : '',
                drag?.id === banner.id ? 'adm-bnr-row--dragged' : '',
                showLineBefore(index) ? 'adm-bnr-row--drop-before' : '',
                index === banners.length - 1 && showLineBefore(banners.length) ? 'adm-bnr-row--drop-after' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {sortable ? (
                <button
                  type="button"
                  className="adm-bnr-handle"
                  aria-label={`Tartibni oʻzgartirish: ${banner.titleUz}, ${index + 1}-oʻrin`}
                  aria-describedby={hintId}
                  {...handle}
                >
                  <HolderOutlined aria-hidden="true" />
                </button>
              ) : null}
              {sortable ? (
                <SortSteps
                  label={banner.titleUz}
                  index={index}
                  count={banners.length}
                  up={stepProps(banner.id, 'up')}
                  down={stepProps(banner.id, 'down')}
                />
              ) : null}
              <BannerPreview
                title={banner.titleUz}
                buttonText={banner.target.path ? banner.buttonTextUz : null}
                backgroundColor={banner.backgroundColor}
                imageUrl={(banner.mobileImage ?? banner.desktopImage).thumbnailUrl}
                label={`Banner koʻrinishi: ${banner.titleUz}`}
              />
              <div className="adm-bnr-row__info">
                <span className="adm-bnr-row__title">{banner.titleUz}</span>
                <span className="adm-bnr-row__meta">→ {targetText(banner)}</span>
                <span className="adm-bnr-row__meta">
                  {formatPeriod(banner.startsAtLocal, banner.endsAtLocal, now)} · {banner.titleRu ? 'UZ, RU' : 'UZ'}
                </span>
                <Warnings warnings={banner.warnings} />
              </div>
              <StateBadge state={state} />
              <Link
                to={bannerEditPath(banner.id)}
                className="adm-bnr-edit"
                aria-label={`Tahrirlash: ${banner.titleUz}`}
                aria-current={banner.id === selectedId ? 'true' : undefined}
                data-edit-id={banner.id}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4 20h4L19 9l-4-4L4 16v4z" />
                  <path d="M13 7l4 4" />
                </svg>
              </Link>
            </li>
          );
        })}
      </ol>
      <p className="sr-only" aria-live="polite">
        {[announcement, orderStatus].filter(Boolean).join('. ')}
      </p>
    </>
  );
}
