import { Button, Checkbox, Form, Input, Radio, Select } from 'antd';
import type { KeyboardEvent, ReactNode } from 'react';
import { Link } from 'react-router';
import type { ProductFull, ProductStatus } from '@/api/products';
import { config } from '@/config';
import { TOUCH_QUERY, useMediaQuery } from '@/hooks/useMediaQuery';
import { formatMoney, SITE_STOCK_NOTE, STATUS_LABEL, stockLevel } from '../format';
import type { CategoryOption } from '../controls';
import type { EditorPendingInfo } from '@/components/editor';
import { DescriptionField } from './DescriptionField';
import { savedAtLabel } from './drafts';
import { ImagesField, type UploadsSummary } from './ImagesField';
import { NumberInput } from './NumberInput';
import { sharePreview, siteHost, type PriceSource } from './share-preview';
import { TranslateIcon } from './icons';
import {
  asNumber,
  COST_RULES,
  LANG_LABEL,
  LANGS,
  LIMITS,
  numberProblem,
  PRICE_RULES,
  SKU_PATTERN,
  SLUG_PATTERN,
  STOCK_RULES,
  type Lang,
  type NumberRules,
  type NumberValue,
  type ProductFormValues,
  withDefaults,
} from './values';

const STATUSES: readonly ProductStatus[] = ['PUBLISHED', 'DRAFT', 'HIDDEN'];

const max = (limit: number) => ({ max: limit, message: `Koʻpi bilan ${limit} belgi` });

/** Son maydoni qoidasi: majburiy bo'lsa — bo'sh emas; harf, minus, kasr, 0 — xabar (C1) */
const numberRule = (rules: NumberRules, required: string | null) => ({
  validator: async (_: unknown, value: NumberValue | undefined) => {
    if (value === null || value === undefined) {
      if (required) throw new Error(required);
      return;
    }
    const problem = numberProblem(value, rules);
    if (problem) throw new Error(problem);
  },
});

export function Card({
  title,
  extra,
  children,
  className,
}: {
  title: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`adm-pf-card${className ? ` ${className}` : ''}`}>
      <div className="adm-pf-card__head">
        <h2 className="adm-pf-card__title">{title}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

/** Ruscha tab tanlanganda bo'lim sarlavhasi yonida — qaysi til tahrirlanayotgani */
function LangChip({ lang }: { lang: Lang }) {
  return lang === 'ru' ? (
    <span className="adm-pf-lang-chip" lang="ru">
      Русский
    </span>
  ) : null;
}

// --- Asosiy ma'lumot --------------------------------------------------------------

interface BasicProps {
  lang: Lang;
  onLangChange(lang: Lang): void;
  onCopyFromUz(): void;
}

export function BasicSection({ lang, onLangChange, onCopyFromUz }: BasicProps) {
  const form = Form.useFormInstance<ProductFormValues>();
  const shortUz = (Form.useWatch('shortDescriptionUz', form) as string | undefined) ?? '';
  const shortRu = (Form.useWatch('shortDescriptionRu', form) as string | undefined) ?? '';
  const nameUz = (Form.useWatch('nameUz', form) as string | undefined) ?? '';

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = LANGS.indexOf(lang);
    const keys: Record<string, Lang | undefined> = {
      ArrowRight: LANGS[(index + 1) % LANGS.length],
      ArrowLeft: LANGS[(index - 1 + LANGS.length) % LANGS.length],
      Home: LANGS[0],
      End: LANGS.at(-1),
    };
    const next = keys[event.key];
    if (!next) return;
    event.preventDefault();
    onLangChange(next);
    document.getElementById(`adm-pf-tab-${next}`)?.focus();
  };

  return (
    <Card
      title="Asosiy maʼlumot"
      extra={
        // WAI-ARIA tablar: Tab bilan faqat tanlangani, ← → / Home / End bilan almashtiriladi
        <div role="tablist" aria-label="Til" className="adm-pf-tabs">
          {LANGS.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              id={`adm-pf-tab-${item}`}
              aria-selected={lang === item}
              aria-controls="adm-pf-basic"
              aria-describedby="adm-pf-lang-note"
              tabIndex={lang === item ? 0 : -1}
              lang={item}
              onClick={() => onLangChange(item)}
              onKeyDown={onTabKey}
            >
              {LANG_LABEL[item]}
            </button>
          ))}
          <span id="adm-pf-lang-note" className="sr-only">
            Til hamma boʻlimda almashadi: tavsif, xususiyatlar, yetkazish va SEO
          </span>
        </div>
      }
    >
      <div id="adm-pf-basic" role="tabpanel" aria-labelledby={`adm-pf-tab-${lang}`} className="adm-pf-fields">
        {lang === 'ru' ? (
          <div className="adm-pf-copy">
            <span className="adm-pf-hint">Ruscha boʻsh qolgan maydonlar rus saytida oʻzbekchasi bilan chiqadi.</span>
            <Button size="small" icon={<TranslateIcon size={16} />} onClick={onCopyFromUz}>
              Oʻzbekchadan nusxalash
            </Button>
          </div>
        ) : null}
        <Form.Item
          name="nameUz"
          label="Mahsulot nomi"
          hidden={lang !== 'uz'}
          rules={[{ required: true, whitespace: true, message: 'Nomini kiriting' }, max(LIMITS.name)]}
        >
          <Input maxLength={LIMITS.name} lang="uz" placeholder="Paxta futbolka, oversize" />
        </Form.Item>
        <Form.Item name="nameRu" label="Название товара" hidden={lang !== 'ru'} rules={[max(LIMITS.name)]}>
          <Input maxLength={LIMITS.name} lang="ru" placeholder={nameUz || 'Хлопковая футболка оверсайз'} />
        </Form.Item>
        {(['Uz', 'Ru'] as const).map((part) => {
          const active = lang === part.toLowerCase();
          const count = (part === 'Uz' ? shortUz : shortRu).length;
          return (
            <Form.Item
              key={part}
              name={`shortDescription${part}`}
              hidden={!active}
              label={
                <span className="adm-pf-label-row">
                  <span>{part === 'Uz' ? 'Qisqa tavsif' : 'Краткое описание'}</span>
                  <span className="adm-pf-count" aria-hidden="true">
                    {count} / {LIMITS.shortDescription}
                  </span>
                </span>
              }
              extra={
                active && count >= LIMITS.shortDescription ? (
                  <span>Chegara: {LIMITS.shortDescription} belgi</span>
                ) : (
                  <span className="sr-only">
                    {count} / {LIMITS.shortDescription} belgi
                  </span>
                )
              }
              rules={[max(LIMITS.shortDescription)]}
            >
              <Input.TextArea
                rows={2}
                autoSize={{ minRows: 2, maxRows: 5 }}
                maxLength={LIMITS.shortDescription}
                lang={part.toLowerCase()}
                placeholder={part === 'Uz' ? 'Roʻyxat va ulashishda nom ostida chiqadi' : shortUz || ''}
              />
            </Form.Item>
          );
        })}
        {/* Doim joyida turadigan jonli hudud — matni o'zgarganda ekran o'quvchi aytadi */}
        <span className="sr-only" role="status">
          {(lang === 'uz' ? shortUz : shortRu).length >= LIMITS.shortDescription
            ? `Qisqa tavsif toʻldi — koʻpi bilan ${LIMITS.shortDescription} belgi`
            : ''}
        </span>
      </div>
    </Card>
  );
}

// --- To'liq tavsif -----------------------------------------------------------------

/** Muharrirdagi kutilayotgan yuklashlar soni — maydon nomi bilan (forma hammasini qo'shib kutadi) */
export type EditorPendingHandler = (field: string, count: number, info: EditorPendingInfo) => void;

export function DescriptionSection({ lang, onPendingChange }: { lang: Lang; onPendingChange?: EditorPendingHandler }) {
  return (
    <Card
      title={
        <>
          Toʻliq tavsif <LangChip lang={lang} />
        </>
      }
    >
      {(['Uz', 'Ru'] as const).map((part) => (
        <Form.Item key={part} name={`description${part}`} hidden={lang !== part.toLowerCase()} className="adm-pf-flush">
          <DescriptionField
            label={part === 'Uz' ? 'Toʻliq tavsif' : 'Toʻliq tavsif (ruscha)'}
            lang={part === 'Uz' ? 'uz' : 'ru'}
            onPendingChange={(count, info) => onPendingChange?.(`description${part}`, count, info)}
            placeholder={
              part === 'Uz'
                ? 'Mahsulot haqida batafsil: material, oʻlchamlar, parvarish. «/» — blok qoʻshish'
                : 'Подробно о товаре: материал, размеры, уход'
            }
          />
        </Form.Item>
      ))}
    </Card>
  );
}

// --- Rasmlar ---------------------------------------------------------------------

export function ImagesSection({ onUploadsChange }: { onUploadsChange(summary: UploadsSummary): void }) {
  const form = Form.useFormInstance<ProductFormValues>();
  const images = (Form.useWatch('images', form) as ProductFormValues['images'] | undefined) ?? [];
  const nameUz = (Form.useWatch('nameUz', form) as string | undefined) ?? '';
  // Sensorli ekranda sudrab bo'lmaydi — tartib rasmdagi «⋯» menyusida
  const touch = useMediaQuery(TOUCH_QUERY);
  return (
    <Card
      title={
        <>
          Rasmlar{' '}
          <span className="adm-pf-card__count">
            {images.length} / {LIMITS.images}
          </span>
        </>
      }
      extra={
        <span className="adm-pf-hint">
          Birinchi rasm — asosiy va reklama havolasida chiqadi.{touch ? '' : ' Tartibni sudrab oʻzgartiring.'}
        </span>
      }
      className="adm-pf-card--images"
    >
      <Form.Item
        name="images"
        className="adm-pf-flush"
        dependencies={['status']}
        rules={[
          ({ getFieldValue }) => ({
            warningOnly: true,
            validator: async (_: unknown, value: ProductFormValues['images'] | undefined) => {
              if (getFieldValue('status') === 'PUBLISHED' && !value?.length) {
                throw new Error('Rasmsiz mahsulot saytda va ulashishda rasmsiz chiqadi');
              }
            },
          }),
        ]}
      >
        <ImagesField onUploadsChange={onUploadsChange} productName={nameUz} />
      </Form.Item>
      <Form.Item
        name="videoUrl"
        label="Video havolasi"
        extra="YouTube yoki Instagram Reels — mahsulot sahifasida rasmlardan keyin"
        rules={[
          max(LIMITS.videoUrl),
          {
            validator: async (_: unknown, value: string | undefined) => {
              const text = value?.trim();
              if (!text) return;
              let ok = false;
              try {
                ok = ['http:', 'https:'].includes(new URL(text).protocol);
              } catch {
                ok = false;
              }
              if (!ok) throw new Error('Havola http(s):// bilan boshlanishi kerak');
            },
          },
        ]}
      >
        <Input inputMode="url" placeholder="https://www.youtube.com/watch?v=…" maxLength={LIMITS.videoUrl} />
      </Form.Item>
    </Card>
  );
}

// --- Holat -----------------------------------------------------------------------

export function StatusSection() {
  return (
    <Card title="Holat">
      <Form.Item name="status" className="adm-pf-tight">
        <Select aria-label="Holat" options={STATUSES.map((value) => ({ value, label: STATUS_LABEL[value] }))} />
      </Form.Item>
      <Form.Item name="isNew" valuePropName="checked" noStyle>
        <Checkbox className="adm-pf-check">
          <span>
            «Yangi» belgisi
            <span className="adm-pf-hint">Kartochkada «Yangi» yorligʻi</span>
          </span>
        </Checkbox>
      </Form.Item>
      <Form.Item name="isHit" valuePropName="checked" noStyle>
        <Checkbox className="adm-pf-check">
          <span>
            «Xit» belgisi
            <span className="adm-pf-hint">Kartochkada «Xit» yorligʻi</span>
          </span>
        </Checkbox>
      </Form.Item>
    </Card>
  );
}

// --- Narx -------------------------------------------------------------------------

interface PriceProps {
  /** Tannarx — faqat Administrator */
  withCost: boolean;
  product: ProductFull | null;
}

export function PriceSection({ withCost, product }: PriceProps) {
  const form = Form.useFormInstance<ProductFormValues>();
  const price = asNumber((Form.useWatch('price', form) as NumberValue | undefined) ?? null);
  const cost = asNumber((Form.useWatch('costPrice', form) as NumberValue | undefined) ?? null);
  const promotion = product?.activePromotion ?? null;
  const salePrice = product?.salePrice ?? null;
  const priceChanged = product !== null && price !== product.price;
  const belowCost = withCost && price !== null && price > 0 && cost !== null && price < cost;
  const saleBelowCost =
    withCost && !priceChanged && salePrice !== null && cost !== null && salePrice < cost && !belowCost;

  return (
    <Card title="Narx">
      <div className={withCost ? 'adm-pf-two' : undefined}>
        <Form.Item name="price" label="Narx, soʻm" rules={[numberRule(PRICE_RULES, 'Narxni kiriting')]}>
          <NumberInput placeholder="239 000" />
        </Form.Item>
        {withCost ? (
          <Form.Item name="costPrice" label="Tannarx, soʻm" rules={[numberRule(COST_RULES, null)]}>
            <NumberInput placeholder="120 000" />
          </Form.Item>
        ) : null}
      </div>
      {withCost ? <p className="adm-pf-hint adm-pf-tight-top">Tannarx faqat admin panelda koʻrinadi</p> : null}
      {belowCost ? (
        <p className="adm-pf-note adm-pf-note--warn">
          Narx tannarxdan past: {formatMoney(price)} &lt; {formatMoney(cost)}. Saqlash mumkin, lekin har sotuvda zarar.
        </p>
      ) : null}
      {saleBelowCost ? (
        <p className="adm-pf-note adm-pf-note--warn">
          Aksiyadagi narx ({formatMoney(salePrice)}) tannarxdan ({formatMoney(cost)}) past.
        </p>
      ) : null}
      {/* Doim joyida turadigan jonli hudud — ogohlantirish paydo bo'lganda ekran o'quvchi aytadi */}
      <span className="sr-only" role="status">
        {belowCost ? 'Diqqat: narx tannarxdan past, har sotuvda zarar' : ''}
        {saleBelowCost ? 'Diqqat: aksiyadagi narx tannarxdan past' : ''}
      </span>
      {promotion && salePrice !== null ? (
        <div className="adm-pf-promo">
          <div className="adm-pf-promo__head">
            <span>
              {promotion.nameUz}
              {product?.discountPercent ? ` · −${product.discountPercent}%` : ''}
            </span>
            <span className="adm-pf-promo__badge">Faol</span>
          </div>
          <span>
            {promotion.endsAt ? `${savedAtLabel(promotion.endsAt)} gacha` : 'Muddatsiz'} · saytdagi narx{' '}
            <strong>{formatMoney(salePrice)}</strong>
          </span>
          {priceChanged ? (
            <span className="adm-pf-promo__note">Narx oʻzgarsa, aksiyadagi narx saqlangach qayta hisoblanadi.</span>
          ) : null}
          <Link to={`/promotions/${promotion.id}`}>Aksiyalar boʻlimida tahrirlash</Link>
        </div>
      ) : null}
    </Card>
  );
}

// --- Kategoriya va qoldiq ------------------------------------------------------------

interface CategoryProps {
  categories: CategoryOption[];
  loading: boolean;
  failed: boolean;
  onRetry(): void;
}

export function CategorySection({ categories, loading, failed, onRetry }: CategoryProps) {
  const form = Form.useFormInstance<ProductFormValues>();
  const stock = asNumber((Form.useWatch('stock', form) as NumberValue | undefined) ?? null);
  const madeToOrder = Boolean(Form.useWatch('isMadeToOrder', form));
  return (
    <Card title="Kategoriya va qoldiq">
      <Form.Item
        name="categoryId"
        label="Kategoriya"
        extra={
          failed ? (
            <span className="adm-pf-cat-failed">
              Kategoriyalar yuklanmadi.{' '}
              <button type="button" className="adm-pf-link" onClick={onRetry}>
                Qayta urinish
              </button>
            </span>
          ) : undefined
        }
        dependencies={['status']}
        rules={[
          ({ getFieldValue }) => ({
            validator: async (_: unknown, value: number | null | undefined) => {
              if (getFieldValue('status') === 'PUBLISHED' && !value) throw new Error('Nashr uchun kategoriya tanlang');
            },
          }),
        ]}
      >
        <Select
          showSearch={{ optionFilterProp: 'label' }}
          allowClear
          placeholder="Tanlang"
          options={categories}
          loading={loading}
          notFoundContent={loading ? 'Yuklanmoqda…' : failed ? 'Kategoriyalar yuklanmadi' : 'Topilmadi'}
        />
      </Form.Item>
      <div className="adm-pf-two">
        <Form.Item
          name="sku"
          label="Artikul"
          normalize={(value: string) => value.toUpperCase()}
          rules={[
            {
              validator: async (_: unknown, value: string | undefined) => {
                const text = value?.trim();
                if (text && !SKU_PATTERN.test(text)) {
                  throw new Error('Lotin harflari, raqamlar va - . _ / (64 belgigacha)');
                }
              },
            },
          ]}
        >
          <Input placeholder="Avtomatik" maxLength={LIMITS.sku} autoComplete="off" />
        </Form.Item>
        <Form.Item name="stock" label="Qoldiq, dona" rules={[numberRule(STOCK_RULES, 'Qoldiqni kiriting')]}>
          <NumberInput placeholder="0" />
        </Form.Item>
      </div>
      <Form.Item name="isMadeToOrder" valuePropName="checked" noStyle>
        <Checkbox className="adm-pf-check adm-pf-check--start">
          <span>
            Buyurtma asosida
            <span className="adm-pf-hint">Qoldiq 0 boʻlsa ham buyurtma olinadi</span>
          </span>
        </Checkbox>
      </Form.Item>
      {stock !== null ? <p className="adm-pf-hint">{SITE_STOCK_NOTE[stockLevel(stock, madeToOrder)]}</p> : null}
      <Form.Item name="brand" label="Brend" rules={[max(LIMITS.brand)]} className="adm-pf-tight">
        <Input maxLength={LIMITS.brand} placeholder="Ixtiyoriy" />
      </Form.Item>
    </Card>
  );
}

// --- To'lov va yetkazish ------------------------------------------------------------

export function DeliverySection({ lang, onPendingChange }: { lang: Lang; onPendingChange?: EditorPendingHandler }) {
  const form = Form.useFormInstance<ProductFormValues>();
  const mode = Form.useWatch('deliveryMode', form) as ProductFormValues['deliveryMode'] | undefined;
  return (
    <Card title="Toʻlov va yetkazish shartlari">
      <Form.Item name="deliveryMode" className="adm-pf-tight">
        <Radio.Group className="adm-pf-radios" aria-label="Toʻlov va yetkazish matni">
          <Radio value="default">
            <strong>Umumiy matn</strong>
            <span className="adm-pf-hint">Sozlamalardagi matn barcha mahsulotlarda chiqadi</span>
          </Radio>
          <Radio value="custom">
            <strong>Shu mahsulot uchun alohida</strong>
            <span className="adm-pf-hint">Quyida yoziladi; boʻsh qolsa — umumiy matn</span>
          </Radio>
        </Radio.Group>
      </Form.Item>
      {(['Uz', 'Ru'] as const).map((part) => (
        <Form.Item
          key={part}
          name={`deliveryTerms${part}`}
          hidden={mode !== 'custom' || lang !== part.toLowerCase()}
          className="adm-pf-flush adm-pf-tight-top"
        >
          <DescriptionField
            label={part === 'Uz' ? 'Toʻlov va yetkazish matni' : 'Toʻlov va yetkazish matni (ruscha)'}
            lang={part === 'Uz' ? 'uz' : 'ru'}
            variant="delivery"
            rows={4}
            onPendingChange={(count, info) => onPendingChange?.(`deliveryTerms${part}`, count, info)}
            placeholder={part === 'Uz' ? 'Masalan: Toshkent boʻylab yetkazish 1 kun, toʻlov qabul qilganda.' : ''}
          />
        </Form.Item>
      ))}
      {mode === 'custom' && lang === 'ru' ? <p className="adm-pf-hint">Ruscha matn (Русский tabi)</p> : null}
    </Card>
  );
}

// --- Qidiruv va ulashish --------------------------------------------------------------

interface SeoProps {
  lang: Lang;
  priceSource: PriceSource;
  /** Saqlangan havola (yangi mahsulotda — yo'q) */
  savedSlug: string | null;
}

export function SeoSection({ lang, priceSource, savedSlug }: SeoProps) {
  const form = Form.useFormInstance<ProductFormValues>();
  // Ko'rinish formadagi har o'zgarishda yangilanadi
  const values = Form.useWatch((all: ProductFormValues) => all, { form, preserve: true }) as
    ProductFormValues | undefined;
  // Birinchi chizishda forma hali hamma maydonni bermasligi mumkin — yetishmagani standart qiymat bilan
  const preview = values ? sharePreview(withDefaults(values), lang, priceSource) : null;
  const suffix = lang === 'uz' ? 'Uz' : 'Ru';

  return (
    <Card
      title={
        <>
          Qidiruv va ulashishda koʻrinishi <LangChip lang={lang} />
        </>
      }
    >
      {preview ? (
        <figure className="adm-pf-share" aria-label="Ulashishdagi koʻrinish">
          {preview.imageUrl ? (
            <img className="adm-pf-share__img" src={preview.imageUrl} alt="" />
          ) : (
            <span className="adm-pf-share__img" aria-hidden="true" />
          )}
          <figcaption className="adm-pf-share__text" lang={lang}>
            <span className="adm-pf-share__host">{siteHost(config.siteUrl)}</span>
            <span className="adm-pf-share__title">{preview.title}</span>
            <span className="adm-pf-share__desc">{preview.description}</span>
          </figcaption>
        </figure>
      ) : null}
      <p className="adm-pf-hint">Instagram, Telegram va Googleʼda shu koʻrinishda chiqadi</p>
      {preview ? (
        <p className="adm-pf-hint adm-pf-search-title">
          Qidiruvdagi sarlavha: <span lang={lang}>{preview.searchTitle}</span>
        </p>
      ) : null}

      {(['Uz', 'Ru'] as const).map((part) => (
        <div key={part} hidden={part !== suffix}>
          <Form.Item
            name={`seoTitle${part}`}
            label="SEO sarlavha"
            extra="Boʻsh boʻlsa — mahsulot nomi"
            rules={[max(LIMITS.seoTitle)]}
          >
            <Input maxLength={LIMITS.seoTitle} lang={part.toLowerCase()} />
          </Form.Item>
          <Form.Item
            name={`seoDescription${part}`}
            label="SEO tavsif"
            extra="Boʻsh boʻlsa — qisqa tavsif"
            rules={[max(LIMITS.seoDescription)]}
          >
            <Input.TextArea rows={3} maxLength={LIMITS.seoDescription} lang={part.toLowerCase()} />
          </Form.Item>
        </div>
      ))}
      <Form.Item
        name="slug"
        label="Sahifa havolasi"
        normalize={(value: string) => value.toLowerCase()}
        extra={savedSlug ? 'Oʻzgarsa, eski havola yangisiga yoʻnaltiriladi' : 'Boʻsh qolsa nomdan yasaladi'}
        rules={[
          max(LIMITS.slug),
          {
            validator: async (_: unknown, value: string | undefined) => {
              const text = value?.trim();
              if (text && !SLUG_PATTERN.test(text)) throw new Error('Kichik lotin harflari, raqamlar va tire');
            },
          },
        ]}
      >
        <Input
          prefix={<span className="adm-pf-prefix">/{lang}/product/</span>}
          maxLength={LIMITS.slug}
          autoComplete="off"
          placeholder="paxta-futbolka"
        />
      </Form.Item>
      {/* Tilga bog'liq emas: uz/ru tablaridan tashqarida, ikkala tilda bir xil ko'rinadi */}
      <Form.Item
        name="searchKeywords"
        label="Qidiruv soʻzlari"
        extra="Vergul bilan yozing. Saytda koʻrinmaydi — xaridor shu soʻzlar bilan qidirsa ham mahsulot chiqadi. Lotin yoki kirill — farqi yoʻq."
        rules={[max(LIMITS.searchKeywords)]}
      >
        <Input.TextArea
          rows={2}
          autoSize={{ minRows: 2, maxRows: 5 }}
          maxLength={LIMITS.searchKeywords}
          placeholder="Masalan: смазка, lubrikant, gel"
        />
      </Form.Item>
    </Card>
  );
}
