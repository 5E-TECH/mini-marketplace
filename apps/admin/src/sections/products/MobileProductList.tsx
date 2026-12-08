import { Button, Spin } from 'antd';
import type { ReactNode, Ref } from 'react';
import type { ProductListItem } from '@/api/products';
import { formatMoney, formatNumber, STATUS_LABEL, stockLevel, stockText } from './format';
import { StatusPill, Thumb } from './parts';

interface MobileProductListProps {
  /** Fokus qaytadigan joy (bosilgan tugma yo'qolganda) */
  ref?: Ref<HTMLDivElement>;
  id: string;
  items: ProductListItem[];
  total: number;
  /** Birinchi yuklanish (ro'yxat hali yo'q) */
  initialLoading: boolean;
  /** Filtr o'zgarib, yangi ro'yxat kelyapti — eskisi xira */
  refreshing: boolean;
  /** Yangi filtr yuklanmadi (xato) — eski ro'yxat xira qoladi */
  stale: boolean;
  loadingMore: boolean;
  /** «Yana yuklash» xato bilan tugadi */
  moreFailed: boolean;
  hasMore: boolean;
  onMore(): void;
  onOpen(item: ProductListItem): void;
  empty: ReactNode;
}

const cardLabel = (item: ProductListItem) =>
  `Tez tahrirlash: ${item.nameUz}, ${formatMoney(item.salePrice ?? item.price)}, ${stockText(item.stock, item.isMadeToOrder)}, ${STATUS_LABEL[item.status]}`;

/** Telefon: kartochkalar (maket: AdminMobileProducts). Bosilsa — «Tez tahrirlash». */
export function MobileProductList(props: MobileProductListProps) {
  const {
    ref,
    id,
    items,
    total,
    initialLoading,
    refreshing,
    stale,
    loadingMore,
    moreFailed,
    hasMore,
    onMore,
    onOpen,
    empty,
  } = props;
  if (initialLoading) {
    return (
      <div id={id} className="adm-pl-mlist adm-pl-mlist--loading" aria-busy="true">
        <Spin />
      </div>
    );
  }
  return (
    <div
      ref={ref}
      id={id}
      tabIndex={-1}
      className={refreshing || stale ? 'adm-pl-mlist adm-pl-mlist--stale' : 'adm-pl-mlist'}
      aria-busy={refreshing || loadingMore}
    >
      {items.length ? (
        <ul className="adm-pl-mcards">
          {items.map((item) => {
            const level = stockLevel(item.stock, item.isMadeToOrder);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="adm-pl-mcard"
                  aria-label={cardLabel(item)}
                  onClick={() => onOpen(item)}
                >
                  <Thumb image={item.image} large />
                  <span className="adm-pl-mcard__body">
                    <span className="adm-pl-mcard__name">{item.nameUz}</span>
                    <span className="adm-pl-mcard__price">
                      <span className={item.salePrice === null ? 'adm-pl-price' : 'adm-pl-price adm-pl-price--sale'}>
                        {formatMoney(item.salePrice ?? item.price)}
                      </span>
                      {item.salePrice === null ? null : <s className="adm-pl-old">{formatNumber(item.price)}</s>}
                    </span>
                    <span className="adm-pl-mcard__meta">
                      <span className="adm-pl-mcard__sku">
                        {item.sku} ·{' '}
                        <span className={`adm-pl-mstock adm-pl-mstock--${level}`}>
                          {stockText(item.stock, item.isMadeToOrder)}
                        </span>
                      </span>
                      <StatusPill status={item.status} />
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        empty
      )}
      {items.length ? (
        <div className="adm-pl-mfooter">
          <span>
            {formatNumber(total)} tadan {formatNumber(items.length)} tasi koʻrsatilmoqda
          </span>
          {moreFailed ? (
            <span className="adm-pl-mfooter__error" role="alert">
              Keyingi mahsulotlarni yuklab boʻlmadi
            </span>
          ) : null}
          {hasMore ? (
            <Button className="adm-pl-more" loading={loadingMore} onClick={onMore}>
              {moreFailed ? 'Qayta urinish' : 'Yana yuklash'}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
