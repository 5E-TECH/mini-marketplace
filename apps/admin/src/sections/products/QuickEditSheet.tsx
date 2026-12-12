import { Alert, Button, Drawer, InputNumber } from 'antd';
import { useEffect, useEffectEvent, useId, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import {
  fetchProduct,
  quickUpdateProduct,
  type ProductDetails,
  type ProductListItem,
  type ProductStatus,
  type ProductWarning,
  type QuickEdit,
} from '@/api/products';
import { useAdmin } from '@/auth/session';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { formatMoney, formatNumber, SITE_STOCK_NOTE, STATUS_LABEL, stockLevel } from './format';
import { CloseIcon, MinusIcon, PercentIcon, PlusIcon } from './icons';
import { productPath } from './list-query';
import { Thumb } from './parts';

const MAX_PRICE = 2_000_000_000;
const MAX_STOCK = 1_000_000;
const STATUSES: readonly ProductStatus[] = ['PUBLISHED', 'DRAFT', 'HIDDEN'];

/**
 * «189 000». O'qishda AntD'ning standart parseri bo'shliqlarni o'zi olib tashlaydi va bo'sh maydonda `null` beradi
 * (o'zimizniki `Number('')` = 0 qaytarib, tozalangan maydonda «0» qolardi: 250000 yozilsa 2 500 000 saqlanardi).
 */
const groupDigits = (value: string | number | undefined) =>
  value === undefined || value === '' ? '' : String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

interface QuickEditSheetProps {
  /** Tahrirlanayotgan mahsulot (yopilganda ham oxirgisi — yopilish animatsiyasi uchun) */
  item: ProductListItem | null;
  open: boolean;
  onClose(): void;
  /**
   * Saqlandi: server javobi (ro'yxatdagi qator darhol yangilanadi). `keepOpen` — narx o'zgarishi kutilmagan
   * ogohlantirish berdi (masalan, aksiyadagi narx tannarxdan pastga tushdi): varaq ochiq qoladi, ogohlantirish unda.
   */
  onSaved(product: ProductDetails, keepOpen: boolean): void;
  /** Yopilish tugadi (fokus qaytarilgandan keyin) */
  onClosed?(): void;
}

/**
 * Telefonda «Tez tahrirlash» (maket: AdminMobileProducts): narx, qoldiq, holat.
 * Ochilganda to'liq mahsulot so'raladi — aksiya nomi va eng so'nggi versiya (boshqa admin saqlagan bo'lsa — 409).
 */
export function QuickEditSheet({ item, open, onClose, onSaved, onClosed }: QuickEditSheetProps) {
  const titleId = useId();
  return (
    <Drawer
      open={open}
      placement="bottom"
      size="auto"
      closable={false}
      onClose={onClose}
      afterOpenChange={(visible) => {
        if (!visible && onClosed) setTimeout(onClosed, 0);
      }}
      aria-labelledby={titleId}
      rootClassName="adm-pl-sheet"
      destroyOnHidden
    >
      {item ? (
        <QuickEditForm key={item.id} item={item} open={open} titleId={titleId} onClose={onClose} onSaved={onSaved} />
      ) : null}
    </Drawer>
  );
}

interface FormProps {
  item: ProductListItem;
  open: boolean;
  titleId: string;
  onClose(): void;
  onSaved(product: ProductDetails, keepOpen: boolean): void;
}

interface Problem {
  message: string;
  details?: string[];
  /** NOT_PUBLISHABLE — holat almashtirilsa o'z-o'zidan eskiradi */
  code?: string;
}

interface Values {
  price: number;
  stock: number;
  status: ProductStatus;
}

/** «Saytda 551 000 soʻm, tannarx 586 000 soʻm.» — ogohlantirish nimaga solishtirilgani */
function warningDetails(details: ProductDetails | null, costPrice: number | null): string | undefined {
  if (!details || costPrice === null) return undefined;
  return `Saytda ${formatMoney(details.salePrice ?? details.price)}, tannarx ${formatMoney(costPrice)}. Narxni tuzatib qayta saqlang yoki varaqni yoping.`;
}

function QuickEditForm({ item, open, titleId, onClose, onSaved }: FormProps) {
  const admin = useAdmin();
  const [details, setDetails] = useState<ProductDetails | null>(null);
  const [base, setBase] = useState({
    price: item.price,
    stock: item.stock,
    status: item.status,
    version: item.version,
  });
  const [price, setPrice] = useState<number | null>(item.price);
  const [stock, setStock] = useState<number | null>(item.stock);
  const [status, setStatus] = useState<ProductStatus>(item.status);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** Server maydon xatolari; `code` — qaysi xatodan (NOT_PUBLISHABLE holat almashsa eskiradi) */
  const [fieldErrors, setFieldErrors] = useState<{ price?: string; stock?: string; code?: string }>({});
  /** Qoldiq +/− bilan o'zgarganda ekran o'quvchiga aytiladi (maketdagi aria-live) */
  const [stockAnnouncement, setStockAnnouncement] = useState('');
  /** Tannarxdan past narx: qaysi qiymat uchun «Baribir saqlaysizmi?» so'raldi (narx o'zgarsa — qayta so'raladi) */
  const [confirmPrice, setConfirmPrice] = useState<number | null>(null);
  /** Saqlangandan keyingi kutilmagan ogohlantirishlar (server `warnings`) */
  const [notice, setNotice] = useState<ProductWarning[] | null>(null);
  /** Server maydon xatosidan keyin fokus shu maydonga (Saqlash tugmasida qolib, xato eshitilmay qolmasin) */
  const [focusField, setFocusField] = useState<{ field: 'price' | 'stock' } | null>(null);
  const priceId = `${titleId}-price`;
  const stockId = `${titleId}-stock-input`;

  useEffect(() => {
    if (focusField) document.getElementById(focusField.field === 'price' ? priceId : stockId)?.focus();
  }, [focusField, priceId, stockId]);

  /**
   * Serverdagi joriy qiymatlar. `untouched` — foydalanuvchi tegmagan maydonlar qanday qiymatda turgani: ular serverdagisi
   * bilan almashtiriladi (aks holda 409 dan keyin qayta saqlash boshqa adminning, masalan, qoldiq o'zgarishini bosib ketardi).
   */
  const load = (signal?: AbortSignal, untouched?: Values) =>
    fetchProduct(item.id, signal).then(
      (product) => {
        setDetails(product);
        setBase({ price: product.price, stock: product.stock, status: product.status, version: product.version });
        if (untouched) {
          setPrice((value) => (value === untouched.price ? product.price : value));
          setStock((value) => (value === untouched.stock ? product.stock : value));
          setStatus((value) => (value === untouched.status ? product.status : value));
        }
        return product;
      },
      (error: unknown) => {
        if (!isAbortError(error) && !signal?.aborted) setProblem({ message: errorMessage(error) });
        return null;
      },
    );

  // Ochilganda bir marta (komponent mahsulot `id` si bilan yangidan yaratiladi)
  const loadOnOpen = useEffectEvent((signal: AbortSignal) => load(signal, item));
  useEffect(() => {
    const controller = new AbortController();
    void loadOnOpen(controller.signal);
    return () => controller.abort();
  }, []);

  const dirty = price !== base.price || stock !== base.stock || status !== base.status;
  useUnsavedChangesGuard(open && dirty);

  const priceMissing = price === null;
  const stockMissing = stock === null;
  const priceError = fieldErrors.price ?? (priceMissing ? 'Narxni kiriting' : undefined);
  const stockError = fieldErrors.stock ?? (stockMissing ? 'Qoldiqni kiriting' : undefined);
  // Tannarx — faqat Administratorga (mahsulot formasidagi kabi): Menejerda tannarx bilan solishtirish ham, summasi ham yo'q
  const costPrice = admin.role === 'ADMIN' ? ((details ? details.costPrice : item.costPrice) ?? null) : null;
  /** Yangi narx tannarxdan past (API `PRICE_BELOW_COST`) — saqlashdan oldin so'raladi */
  const belowCost = price !== null && price !== base.price && costPrice !== null && price < costPrice;
  const confirming = belowCost && confirmPrice === price;
  const madeToOrder = details?.isMadeToOrder ?? item.isMadeToOrder;
  const level = stockLevel(stock ?? 0, madeToOrder);
  const promotion = details?.activePromotion ?? null;
  const salePrice = details ? details.salePrice : item.salePrice;
  const discount = details ? details.discountPercent : item.discountPercent;

  const stepStock = (delta: number) => {
    const next = Math.min(MAX_STOCK, Math.max(0, (stock ?? 0) + delta));
    setStock(next);
    setFieldErrors((errors) => ({ ...errors, stock: undefined }));
    setStockAnnouncement(`Qoldiq ${formatNumber(next)} dona. ${SITE_STOCK_NOTE[stockLevel(next, madeToOrder)]}`);
  };

  const changeStatus = (value: ProductStatus) => {
    setStatus(value);
    // Nashr talablari faqat «Nashr etilgan» uchun: qoralama sifatida saqlashga xalaqit bermasin
    setFieldErrors((errors) => (errors.code === 'NOT_PUBLISHABLE' ? {} : errors));
    setProblem((current) => (current?.code === 'NOT_PUBLISHABLE' ? null : current));
  };

  const save = async () => {
    if (price === null || stock === null) return;
    if (!dirty) {
      onClose();
      return;
    }
    if (belowCost && confirmPrice !== price) {
      setConfirmPrice(price);
      return;
    }
    const body: QuickEdit = { version: base.version };
    if (price !== base.price) body.price = price;
    if (stock !== base.stock) body.stock = stock;
    if (status !== base.status) body.status = status;
    setSaving(true);
    setProblem(null);
    setNotice(null);
    setFieldErrors({});
    try {
      const product = await quickUpdateProduct(item.id, body);
      // Narx o'zgargan saqlashda tasdiqlanmagan ogohlantirish (aksiyadagi narx tannarxdan past) — varaqda ko'rsatiladi,
      // narxni darhol tuzatish mumkin. Faqat qoldiq/holat o'zgargan bo'lsa — ro'yxatdagi xabarda.
      const unexpected =
        body.price === undefined
          ? []
          : (product.warnings ?? []).filter((warning) => !(warning.code === 'PRICE_BELOW_COST' && belowCost));
      if (unexpected.length) {
        setDetails(product);
        setBase({ price: product.price, stock: product.stock, status: product.status, version: product.version });
        setPrice(product.price);
        setStock(product.stock);
        setStatus(product.status);
        setConfirmPrice(null);
        setNotice(unexpected);
      }
      onSaved(product, unexpected.length > 0);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') {
        const fresh = await load(undefined, base);
        setProblem({
          message: fresh
            ? `Bu mahsulotni boshqa admin oʻzgartirdi: narx ${formatMoney(fresh.price)}, qoldiq ${formatNumber(fresh.stock)}, ${STATUS_LABEL[fresh.status].toLowerCase()}. Qiymatlarni tekshirib, qayta saqlang.`
            : error.message,
        });
      } else if (error instanceof ApiError && (error.code === 'NOT_PUBLISHABLE' || error.code === 'VALIDATION_ERROR')) {
        const own = { price: error.fieldError('price'), stock: error.fieldError('stock'), code: error.code };
        setFieldErrors(own);
        const rest = error.fields.filter((field) => field.field !== 'price' && field.field !== 'stock');
        if (rest.length || !(own.price || own.stock)) {
          setProblem({ message: error.message, details: rest.map((field) => field.message), code: error.code });
        } else {
          setFocusField({ field: own.price ? 'price' : 'stock' });
        }
      } else {
        setProblem({ message: errorMessage(error) });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="adm-pl-qe"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      noValidate
    >
      <span className="adm-pl-qe__grip" aria-hidden="true" />
      <div className="adm-pl-qe__head">
        <h2 id={titleId} className="adm-pl-qe__title">
          Tez tahrirlash
        </h2>
        <button
          type="button"
          className="adm-pl-qe__close"
          aria-label="Yopish, oʻzgarishlarni saqlamasdan"
          onClick={onClose}
        >
          <CloseIcon size={20} />
        </button>
      </div>

      <div className="adm-pl-qe__product">
        <Thumb image={item.image} />
        <span className="adm-pl-qe__product-text">
          <span className="adm-pl-qe__name">{item.nameUz}</span>
          <span className="adm-pl-qe__meta">
            {item.sku}
            {item.category ? ` · ${item.category.path ?? item.category.name}` : ''}
          </span>
        </span>
      </div>

      {problem ? (
        <Alert
          type="error"
          showIcon
          title={problem.message}
          description={
            problem.details?.length ? (
              <ul className="adm-pl-qe__problems">
                {problem.details.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            ) : undefined
          }
        />
      ) : null}

      {notice ? (
        <Alert
          type="warning"
          showIcon
          title={`Saqlandi. Diqqat: ${notice.map((warning) => warning.message).join('; ')}`}
          description={warningDetails(details, costPrice)}
        />
      ) : null}

      <div className="adm-pl-qe__field">
        <label className="adm-pl-qe__label" htmlFor={priceId}>
          Narx, soʻm
        </label>
        <InputNumber<number>
          id={priceId}
          className="adm-pl-qe__price"
          value={price}
          min={0}
          max={MAX_PRICE}
          precision={0}
          controls={false}
          inputMode="numeric"
          formatter={groupDigits}
          status={priceError ? 'error' : undefined}
          aria-invalid={Boolean(priceError)}
          aria-describedby={priceError ? `${titleId}-price-error` : undefined}
          onChange={(value) => {
            setPrice(value);
            setNotice(null);
            setFieldErrors((errors) => ({ ...errors, price: undefined }));
          }}
        />
        {priceError ? (
          <span id={`${titleId}-price-error`} className="adm-pl-qe__error">
            {priceError}
          </span>
        ) : null}
      </div>

      {confirming && costPrice !== null ? (
        <Alert
          type="warning"
          showIcon
          title="Narx tannarxdan past"
          description={`Tannarx ${formatMoney(costPrice)}, yangi narx ${formatMoney(price)}. Baribir saqlaysizmi?`}
        />
      ) : null}

      {promotion && salePrice !== null ? (
        <div className="adm-pl-qe__promo">
          <PercentIcon size={16} />
          <span>
            Aksiyada:{' '}
            <strong>
              «{promotion.nameUz}»{discount ? ` −${discount}%` : ''}
            </strong>{' '}
            — saytda {formatMoney(salePrice)}. Aksiyani «Aksiyalar» boʻlimida oʻzgartiring.
          </span>
        </div>
      ) : null}

      <div className="adm-pl-qe__row">
        <span className="adm-pl-qe__stock-text">
          <span className="adm-pl-qe__label" id={`${titleId}-stock`}>
            Qoldiq, dona
          </span>
          <span className={`adm-pl-qe__stock-note adm-pl-qe__stock-note--${level}`}>{SITE_STOCK_NOTE[level]}</span>
        </span>
        <div className="adm-pl-qe__stepper">
          <button
            type="button"
            aria-label="Qoldiqni kamaytirish"
            disabled={(stock ?? 0) <= 0}
            onClick={() => stepStock(-1)}
          >
            <MinusIcon size={18} />
          </button>
          <InputNumber<number>
            id={stockId}
            className="adm-pl-qe__stock"
            value={stock}
            min={0}
            max={MAX_STOCK}
            precision={0}
            controls={false}
            inputMode="numeric"
            aria-labelledby={`${titleId}-stock`}
            status={stockError ? 'error' : undefined}
            aria-invalid={Boolean(stockError)}
            aria-describedby={stockError ? `${titleId}-stock-error` : undefined}
            onChange={(value) => {
              setStock(value);
              setFieldErrors((errors) => ({ ...errors, stock: undefined }));
            }}
          />
          <button
            type="button"
            aria-label="Qoldiqni koʻpaytirish"
            disabled={(stock ?? 0) >= MAX_STOCK}
            onClick={() => stepStock(1)}
          >
            <PlusIcon size={18} />
          </button>
        </div>
      </div>
      {stockError ? (
        <span id={`${titleId}-stock-error`} className="adm-pl-qe__error">
          {stockError}
        </span>
      ) : null}
      <span className="sr-only" aria-live="polite">
        {stockAnnouncement}
      </span>

      <div className="adm-pl-qe__field">
        <span className="adm-pl-qe__label" id={`${titleId}-status`}>
          Holat
        </span>
        <div role="group" aria-labelledby={`${titleId}-status`} className="adm-pl-qe__segments">
          {STATUSES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              className="adm-pl-qe__segment"
              onClick={() => changeStatus(value)}
            >
              {STATUS_LABEL[value]}
            </button>
          ))}
        </div>
      </div>

      <Button
        type="primary"
        htmlType="submit"
        className="adm-pl-qe__save"
        loading={saving}
        // Faqat bo'sh maydon to'sadi: server xatosida tugma (fokusi bilan) qoladi, maydon tuzatilgach qayta saqlanadi
        disabled={priceMissing || stockMissing}
      >
        {confirming ? 'Baribir saqlash' : notice && !dirty ? 'Tayyor' : 'Saqlash'}
      </Button>

      <div className="adm-pl-qe__foot">
        <span>Tavsif va rasmlarni kompyuterda tahrirlash qulayroq</span>
        <Link to={productPath(item.id)}>Toʻliq tahrirlash</Link>
      </div>
    </form>
  );
}
