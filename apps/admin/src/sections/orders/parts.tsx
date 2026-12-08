import type { OrderSource, OrderStatus } from '@/api/orders';
import { SOURCE_LABEL, STATUS_LABEL, utmText } from './format';

/** Holat rangli yorlig'i (maket ranglari: Yangi — qizg'ish, Tasdiqlandi — ko'k, Yuborildi — sariq, …) */
export function StatusPill({ status, large }: { status: OrderStatus; large?: boolean }) {
  return (
    <span className={`adm-od-status adm-od-status--${status}${large ? ' adm-od-status--large' : ''}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

/**
 * Buyurtma qayerdan: «Buyurtma sahifasi» (reklama uchun sahifa) ajralib turadi, «Bir klikda» — oddiy yorliq,
 * savat — yorliqsiz (eng ko'p uchraydigani).
 */
export function SourceBadge({ source }: { source: OrderSource }) {
  if (source === 'CART') return null;
  return (
    <span className={source === 'ORDER_PAGE' ? 'adm-od-badge adm-od-badge--page' : 'adm-od-badge'}>
      {SOURCE_LABEL[source]}
    </span>
  );
}

/** Reklama manbasi (UTM) qisqa: «instagram / kuzgi_aksiya» yoki «Toʻgʻridan-toʻgʻri» */
export function UtmLabel({ utm }: { utm: string }) {
  return <span className="adm-od-utm">{utmText(utm)}</span>;
}
