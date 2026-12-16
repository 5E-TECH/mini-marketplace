import { Alert, App, Modal, Select } from 'antd';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, errorMessage } from '@/api/client';
import { CategoryErrorCode, deleteCategory, type AdminCategory, type CategoryBanner } from '@/api/categories';
import { bannerEditPath } from '@/sections/banners/paths';
import { flatten } from './tree';

/**
 * `deleted` — o'chirildi (yoki boshqa oynada allaqachon o'chirilgan); `stale` — o'chmadi, lekin ro'yxat eskirgan
 * (orada ichiga kategoriya qo'shilgan) — qayta o'qish kerak; `cancelled` — hech narsa o'zgarmadi.
 */
export type DeleteOutcome = 'deleted' | 'stale' | 'cancelled';

interface Moving {
  node: AdminCategory;
  count: number;
  resolve(outcome: DeleteOutcome): void;
}

/** Banner olib boradigan kategoriya: o'chirilmaydi, qaysi bannerlar ekani (havolasi bilan) ko'rsatiladi */
interface Blocked {
  node: AdminCategory;
  banners: CategoryBanner[];
  /** Oyna yopilgach shu natija qaytadi (API'dan bilinsa — `stale`: ro'yxatda bannerlar hali ko'rinmagan) */
  outcome: DeleteOutcome;
  resolve(outcome: DeleteOutcome): void;
}

/** 409 `CATEGORY_HAS_BANNERS` javobidagi bannerlar (bo'lmasa — `null`) */
const bannersOf = (error: unknown): CategoryBanner[] | null =>
  error instanceof ApiError &&
  error.code === CategoryErrorCode.HasBanners &&
  Array.isArray(error.details.banners) &&
  error.details.banners.length > 0
    ? (error.details.banners as CategoryBanner[])
    : null;

const childrenText = (count: number) =>
  `Ichida ${count} ta kategoriya bor. Avval ularni oʻchiring yoki boshqa otaga koʻchiring.`;

const goneText = (node: AdminCategory) => `«${node.nameUz}» boshqa oynada oʻchirilgan — roʻyxat yangilandi`;
const isGone = (error: unknown) => error instanceof ApiError && error.status === 404;

/**
 * Kategoriyani o'chirish (karta TC4, «Band kategoriya himoyalangan»):
 * - ichida kategoriya bor — o'chirilmaydi, nima qilish kerakligi aytiladi;
 * - bosh sahifa banneri unga olib boradi — o'chirilmaydi, bannerlar ro'yxati (tahrirlashga havola) ko'rsatiladi
 *   (aks holda banner jimgina bosilmaydigan yoki 404 ga olib boradigan bo'lib qolardi);
 * - mahsulotlari bor — ularni qaysi kategoriyaga ko'chirish so'raladi, keyin o'chiriladi;
 * - bo'sh — tasdiqlab o'chiriladi.
 * `remove(node)` — natija: {@link DeleteOutcome}.
 */
export function useDeleteCategory(tree: AdminCategory[]) {
  const { modal, message } = App.useApp();
  const [moving, setMoving] = useState<Moving | null>(null);
  const [blocked, setBlocked] = useState<Blocked | null>(null);

  const refuseChildren = (node: AdminCategory, count: number) => {
    modal.warning({
      title: `«${node.nameUz}» ni oʻchirib boʻlmaydi`,
      content: childrenText(count),
      okText: 'Tushunarli',
    });
  };

  const remove = (node: AdminCategory) =>
    new Promise<DeleteOutcome>((resolve) => {
      if (node.children.length > 0) {
        refuseChildren(node, node.children.length);
        resolve('cancelled');
        return;
      }
      if (node.banners.length > 0) {
        setBlocked({ node, banners: node.banners, outcome: 'cancelled', resolve });
        return;
      }
      if (node.productCount > 0) {
        setMoving({ node, count: node.productCount, resolve });
        return;
      }
      modal.confirm({
        title: `«${node.nameUz}» oʻchirilsinmi?`,
        content: 'Kategoriya saytdan ham oʻchadi. Bu amalni ortga qaytarib boʻlmaydi.',
        okText: 'Oʻchirish',
        okButtonProps: { danger: true },
        cancelText: 'Bekor qilish',
        focusable: { autoFocusButton: 'cancel' },
        onCancel: () => resolve('cancelled'),
        onOk: async () => {
          try {
            await deleteCategory(node.id);
            message.success(`«${node.nameUz}» oʻchirildi`);
            resolve('deleted');
          } catch (error) {
            if (isGone(error)) {
              message.info(goneText(node));
              resolve('deleted');
              return;
            }
            // Orada mahsulot yoki ichki kategoriya qo'shilgan bo'lishi mumkin
            if (error instanceof ApiError && error.code === CategoryErrorCode.NotEmpty) {
              const count = Number(error.details.productCount) || node.productCount || 1;
              setMoving({ node, count, resolve });
              return;
            }
            if (error instanceof ApiError && error.code === CategoryErrorCode.HasChildren) {
              refuseChildren(node, Number(error.details.childCount) || 1);
              resolve('stale');
              return;
            }
            // Orada (boshqa oynada) banner shu kategoriyaga yo'naltirilgan
            const banners = bannersOf(error);
            if (banners) {
              setBlocked({ node, banners, outcome: 'stale', resolve });
              return;
            }
            message.error(errorMessage(error));
            resolve('cancelled');
          }
        },
      });
    });

  const dialog = moving ? (
    <MoveProductsDialog
      key={moving.node.id}
      tree={tree}
      moving={moving}
      onDone={(outcome, banners) => {
        setMoving(null);
        if (banners) setBlocked({ node: moving.node, banners, outcome, resolve: moving.resolve });
        else moving.resolve(outcome);
      }}
    />
  ) : blocked ? (
    <BlockedByBannersDialog
      key={blocked.node.id}
      blocked={blocked}
      onDone={() => {
        blocked.resolve(blocked.outcome);
        setBlocked(null);
      }}
    />
  ) : null;

  return { remove, dialog };
}

/** Banner qanday olib boradi: «Kategoriya» yoki «Boshqa havola: /catalog/…» (yashirish oynasida ham) */
export const bannerTargetText = (banner: CategoryBanner) =>
  banner.targetType === 'CATEGORY' ? 'Kategoriya' : `Boshqa havola: ${banner.url ?? ''}`;

interface BlockedByBannersDialogProps {
  blocked: Blocked;
  onDone(): void;
}

/**
 * «Banner olib boradigan kategoriya»: nega o'chmasligi va qaysi bannerlar ekani. Banner nomi — uni tahrirlashga
 * havola (u yerda boshqa sahifaga yo'naltiriladi yoki o'chiriladi). `modal.warning` emas — havola router ichida ishlaydi.
 */
function BlockedByBannersDialog({ blocked, onDone }: BlockedByBannersDialogProps) {
  const { node, banners } = blocked;
  const [open, setOpen] = useState(true);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };

  return (
    <Modal
      open={open}
      title={`«${node.nameUz}» ni oʻchirib boʻlmaydi`}
      okText="Tushunarli"
      onOk={() => setOpen(false)}
      onCancel={() => setOpen(false)}
      afterClose={finish}
      footer={(_, { OkBtn }) => <OkBtn />}
      destroyOnHidden
      rootClassName="adm-cat-dialog"
    >
      <div className="adm-cat-move">
        <Alert
          type="warning"
          showIcon
          title={`Bosh sahifadagi ${banners.length} ta banner shu kategoriyaga olib boradi`}
          description="Kategoriya oʻchirilsa, banner hech qayerga olib bormaydi. Avval bannerni boshqa sahifaga yoʻnaltiring yoki oʻchiring."
        />
        <ul className="adm-cat-banners" aria-label="Kategoriyaga olib boradigan bannerlar">
          {banners.map((banner) => (
            <li key={banner.id} className="adm-cat-banners__item">
              <Link to={bannerEditPath(banner.id)} onClick={finish} className="adm-cat-banners__title">
                {banner.title}
              </Link>
              <span className="adm-cat-banners__meta">
                {bannerTargetText(banner)} · {banner.stateLabel}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

interface MoveProductsDialogProps {
  tree: AdminCategory[];
  moving: Moving;
  /** `banners` — o'chirish paytida banner olib borishi bilindi (oyna yopiladi, bannerlar ko'rsatiladi) */
  onDone(outcome: DeleteOutcome, banners?: CategoryBanner[]): void;
}

/** «Mahsulotlari bor kategoriya»: mahsulotlarni boshqa kategoriyaga ko'chirib o'chirish */
function MoveProductsDialog({ tree, moving, onDone }: MoveProductsDialogProps) {
  const { message } = App.useApp();
  const { node, count } = moving;
  const selectId = useId();
  const [target, setTarget] = useState<number | undefined>(node.parentId ?? undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const outcome = useRef<DeleteOutcome>('cancelled');
  const blockedBy = useRef<CategoryBanner[] | undefined>(undefined);

  const options = tree
    .filter((root) => root.id !== node.id)
    .map((root) => ({
      label: root.nameUz,
      title: root.nameUz,
      options: [root, ...root.children.filter((child) => child.id !== node.id)].map((item) => ({
        value: item.id,
        label: item.parentId === null ? `${item.nameUz} (oʻzi)` : item.nameUz,
      })),
    }));
  const targetName = (id: number) => flatten(tree).find((item) => item.id === id)?.nameUz ?? '';

  const submit = async () => {
    if (target === undefined) {
      setError('Mahsulotlar koʻchiriladigan kategoriyani tanlang');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteCategory(node.id, target);
      outcome.current = 'deleted';
      message.success(`«${node.nameUz}» oʻchirildi, ${count} ta mahsulot «${targetName(target)}» ga koʻchirildi`);
      setOpen(false);
    } catch (failure) {
      const banners = bannersOf(failure);
      if (isGone(failure)) {
        outcome.current = 'deleted';
        message.info(goneText(node));
        setOpen(false);
      } else if (failure instanceof ApiError && failure.code === CategoryErrorCode.HasChildren) {
        outcome.current = 'stale';
        setError(childrenText(Number(failure.details.childCount) || 1));
      } else if (banners) {
        // Orada (boshqa oynada) banner shu kategoriyaga yo'naltirilgan
        outcome.current = 'stale';
        blockedBy.current = banners;
        setOpen(false);
      } else {
        setError(failure instanceof ApiError ? (failure.fields[0]?.message ?? failure.message) : errorMessage(failure));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={`«${node.nameUz}» ni oʻchirish`}
      okText="Koʻchirib, oʻchirish"
      okButtonProps={{ danger: true, loading: saving }}
      cancelText="Bekor qilish"
      cancelButtonProps={{ disabled: saving }}
      onOk={submit}
      onCancel={() => !saving && setOpen(false)}
      afterClose={() => onDone(outcome.current, blockedBy.current)}
      mask={{ closable: !saving }}
      destroyOnHidden
      rootClassName="adm-cat-dialog"
    >
      <div className="adm-cat-move">
        <Alert
          type="warning"
          showIcon
          title={`Kategoriyada ${count} ta mahsulot bor`}
          description="Oʻchirishdan oldin ular boshqa kategoriyaga koʻchiriladi. Mahsulotlar saytda yangi kategoriyada chiqadi."
        />
        <label htmlFor={selectId} className="adm-cat-move__label">
          Mahsulotlar qaysi kategoriyaga koʻchirilsin?
        </label>
        <Select
          id={selectId}
          value={target}
          onChange={(value: number) => {
            setTarget(value);
            setError(null);
          }}
          options={options}
          placeholder="Kategoriyani tanlang"
          showSearch={{ optionFilterProp: 'label' }}
          status={error ? 'error' : undefined}
          style={{ width: '100%' }}
        />
        {error ? (
          <div role="alert" className="adm-cat-error">
            {error}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
