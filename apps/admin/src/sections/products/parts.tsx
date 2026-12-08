import type { ProductImage, ProductListItem, ProductStatus } from '@/api/products';
import { formatMoney, formatNumber, STATUS_LABEL, STOCK_NOTE, stockLevel } from './format';
import { ImageIcon } from './icons';

/** Kichik rasm (40×48 jadvalda, 48×58 telefonda). Rasm yo'q bo'lsa — kulrang joy. */
export function Thumb({ image, large = false }: { image: ProductImage | null; large?: boolean }) {
  const className = large ? 'adm-pl-thumb adm-pl-thumb--lg' : 'adm-pl-thumb';
  if (!image) {
    return (
      <span className={`${className} adm-pl-thumb--empty`}>
        <ImageIcon size={large ? 20 : 18} />
      </span>
    );
  }
  return (
    <img
      className={className}
      src={image.thumbnailUrl ?? image.url}
      alt=""
      width={large ? 48 : 40}
      height={large ? 58 : 48}
      loading="lazy"
      decoding="async"
    />
  );
}

export function StatusPill({ status }: { status: ProductStatus }) {
  return <span className={`adm-pl-status adm-pl-status--${status.toLowerCase()}`}>{STATUS_LABEL[status]}</span>;
}

/** Narx: aksiyada — qizil chegirmali narx va eski narx ustidan chizilgan */
export function PriceCell({ item }: { item: ProductListItem }) {
  if (item.salePrice === null) return <div className="adm-pl-price">{formatMoney(item.price)}</div>;
  return (
    <>
      <div className="adm-pl-price adm-pl-price--sale">{formatMoney(item.salePrice)}</div>
      <div className="adm-pl-old">
        <span className="sr-only">Eski narx: </span>
        <s>{formatMoney(item.price)}</s>
      </div>
    </>
  );
}

/** Qoldiq: son va «Tugagan» / «Kam qoldi» belgisi (C4) */
export function StockCell({ item }: { item: Pick<ProductListItem, 'stock' | 'isMadeToOrder'> }) {
  const level = stockLevel(item.stock, item.isMadeToOrder);
  const note = STOCK_NOTE[level];
  return (
    <>
      <div className="adm-pl-stock">{formatNumber(item.stock)}</div>
      {note ? <div className={`adm-pl-stock-note adm-pl-stock-note--${level}`}>{note}</div> : null}
    </>
  );
}
