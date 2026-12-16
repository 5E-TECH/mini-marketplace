import { Alert, Modal } from 'antd';
import { useRef, useState } from 'react';
import type { AdminCategory, CategoryBanner } from '@/api/categories';
import { bannerTargetText } from './useDeleteCategory';

interface Pending {
  node: AdminCategory;
  banners: CategoryBanner[];
  resolve(confirmed: boolean): void;
}

/**
 * Bosh sahifa banneri olib boradigan kategoriyani saytdan yashirish (a3-rv-R2, o'chirishdagi qoida kabi — a3-03):
 * saqlashdan oldin qaysi bannerlar ekani ko'rsatilib, tasdiq so'raladi. Yashirin kategoriya sahifasi 404 — API bunday
 * bannerni saytga bermaydi (xaridor o'lik bannerga tushmaydi), kategoriya qayta ko'rsatilsa — banner o'zi qaytadi.
 * `confirmHide(node, banners)` — `true`: saqlash mumkin (banner yo'q bo'lsa — darhol `true`).
 */
export function useHideCategory() {
  const [pending, setPending] = useState<Pending | null>(null);

  const confirmHide = (node: AdminCategory, banners: CategoryBanner[]) =>
    banners.length === 0
      ? Promise.resolve(true)
      : new Promise<boolean>((resolve) => setPending({ node, banners, resolve }));

  const dialog = pending ? (
    <HideCategoryDialog
      key={pending.node.id}
      pending={pending}
      onDone={(confirmed) => {
        pending.resolve(confirmed);
        setPending(null);
      }}
    />
  ) : null;

  return { confirmHide, dialog };
}

function HideCategoryDialog({ pending, onDone }: { pending: Pending; onDone(confirmed: boolean): void }) {
  const { node, banners } = pending;
  const [open, setOpen] = useState(true);
  const confirmed = useRef(false);
  // Bolalariga olib boradigan banner ham bor (ota yashirilsa, ichki kategoriyalari ham saytda ko'rinmaydi)
  const viaChildren = banners.some((banner) => !node.banners.some((own) => own.id === banner.id));

  return (
    <Modal
      open={open}
      title={`«${node.nameUz}» saytda yashirilsinmi?`}
      okText="Yashirish"
      cancelText="Bekor qilish"
      onOk={() => {
        confirmed.current = true;
        setOpen(false);
      }}
      onCancel={() => setOpen(false)}
      afterClose={() => onDone(confirmed.current)}
      destroyOnHidden
      rootClassName="adm-cat-dialog"
    >
      <div className="adm-cat-move">
        <Alert
          type="warning"
          showIcon
          title={`Bosh sahifadagi ${banners.length} ta banner shu kategoriyaga${viaChildren ? ' yoki uning ichki kategoriyalariga' : ''} olib boradi`}
          description="Yashirilgan kategoriya sahifasi saytda ochilmaydi, shuning uchun bu bannerlar saytda chiqmaydi. Kategoriya qayta koʻrsatilsa, bannerlar oʻzi qaytadi. Bannerni boshqa sahifaga yoʻnaltirish — «Bannerlar» boʻlimida."
        />
        <ul className="adm-cat-banners" aria-label="Saytdan olib qoʻyiladigan bannerlar">
          {banners.map((banner) => (
            <li key={banner.id} className="adm-cat-banners__item">
              <span className="adm-cat-banners__title">{banner.title}</span>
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
