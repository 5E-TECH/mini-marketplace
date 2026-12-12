import { Alert, App, Button, Checkbox, Form, Input, InputNumber, Result, Select, Spin } from 'antd';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import { fetchProduct } from '@/api/products';
import {
  createPromotion,
  fetchPromotion,
  previewPromotion,
  PROMOTION_LIMITS,
  updatePromotion,
  type DiscountType,
  type PromotionAnalysis,
  type PromotionDetails,
  type PromotionPreviewInput,
  type SavedPromotion,
} from '@/api/promotions';
import { ErrorCode } from '@/api/types';
import { SECTIONS } from '@/app/sections';
import { canAccess } from '@/auth/roles';
import { useAdmin } from '@/auth/session';
import { DATE_TIME_FORMAT_ERROR } from '@/components/date-time-text';
import { PageHeader } from '@/components/PageHeader';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { apiFieldName, useScrollToField } from '@/hooks/useScrollToField';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { browserOutsideTashkent, TashkentDateTime, tashkentClock } from './DateTimeField';
import { formatDateTime, isTashkentTime, ROUNDING_OPTIONS, tashkentNow, tashkentToMs, VALUE_LABEL } from './format';
import {
  changedFields,
  emptyValues,
  endsAtError,
  isDirty,
  previewInput,
  scopeError,
  toInput,
  valueError,
  valuesFromPromotion,
  type PromotionFormValues,
} from './form-model';
import { LinkButton } from './LinkButton';
import { parsePromotionProducts } from './new-promotion-link';
import { OtherPromotions } from './OtherPromotions';
import { StatusTag, useCategoryCatalog, useNow } from './parts';
import { bannerForPromotionPath, parseCopyId, promotionsListPath } from './paths';
import { ResultPanel, type PreviewState } from './ResultPanel';
import { CategorySelection, ProductSelection, ScopeCards, TypeSwitch } from './ScopeFields';
import './promotions.css';

const PREVIEW_DEBOUNCE_MS = 400;
const FORM_FIELDS = new Set<string>(Object.keys(emptyValues()));

/** Saqlangandan keyingi xabar — aksiya qachon saytda ekani bilan (TC1) */
function savedMessage(saved: SavedPromotion): string {
  const name = `«${saved.nameUz}»`;
  switch (saved.status) {
    case 'ACTIVE':
      return `${name} saqlandi — aksiya faol, narxlar saytda yangilandi`;
    case 'SCHEDULED':
      return `${name} saqlandi — ${formatDateTime(saved.startsAtLocal)} da oʻzi yoqiladi`;
    case 'ENDED':
      return `${name} saqlandi — muddati tugagan, saytda koʻrinmaydi`;
    default:
      return `${name} saqlandi — «Saytda» oʻchiq, saytda koʻrinmaydi`;
  }
}

/** «Natija» uchun server hisobi: forma o'zgargach 400 ms kutib, eski so'rov bekor qilinadi */
function usePreview(values: PromotionFormValues, excludeId?: number): PreviewState & { retry(): void } {
  const input = previewInput(values, excludeId);
  const key = input ? JSON.stringify(input) : '';
  const [attempt, setAttempt] = useState(0);
  const requestKey = key ? `${attempt}#${key}` : '';
  /** Oxirgi kelgan javob (qaysi so'rovniki ekani bilan) */
  const [done, setDone] = useState<{ key: string; analysis?: PromotionAnalysis; error?: unknown } | null>(null);

  useEffect(() => {
    if (!requestKey) return;
    const controller = new AbortController();
    const body = JSON.parse(requestKey.slice(requestKey.indexOf('#') + 1)) as PromotionPreviewInput;
    const timer = window.setTimeout(() => {
      previewPromotion(body, controller.signal).then(
        (analysis) => setDone({ key: requestKey, analysis }),
        (error: unknown) => {
          if (controller.signal.aborted || isAbortError(error)) return;
          setDone({ key: requestKey, error });
        },
      );
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [requestKey]);

  const retry = () => setAttempt((value) => value + 1);
  if (!requestKey) return { status: 'idle', retry };
  if (done?.key !== requestKey) return { status: 'loading', analysis: done?.analysis, retry };
  return done.error
    ? { status: 'error', error: done.error, retry }
    : { status: 'ready', analysis: done.analysis, retry };
}

/** Namuna mahsulot rasmi (saytdagi kartochkaga o'xshatish uchun) */
function useProductImage(productId: number | undefined): string | null {
  const [images, setImages] = useState<ReadonlyMap<number, string | null>>(new Map());
  useEffect(() => {
    if (productId === undefined || images.has(productId)) return;
    const controller = new AbortController();
    fetchProduct(productId, controller.signal).then(
      (product) => {
        // Eski javoblarda rasm ro'yxati bo'lmasligi mumkin
        const image = product.images?.[0];
        setImages((previous) => new Map(previous).set(productId, image ? (image.thumbnailUrl ?? image.url) : null));
      },
      () => {
        if (!controller.signal.aborted) setImages((previous) => new Map(previous).set(productId, null));
      },
    );
    return () => controller.abort();
  }, [productId, images]);
  return productId === undefined ? null : (images.get(productId) ?? null);
}

function OptionRow({
  checked,
  onChange,
  children,
  hint,
}: {
  checked?: boolean;
  onChange?(checked: boolean): void;
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="adm-promo-option">
      <Checkbox
        className="adm-promo-option__box"
        checked={checked}
        onChange={(event) => onChange?.(event.target.checked)}
      >
        {children}
      </Checkbox>
      {hint && checked ? <p className="adm-promo-option__hint">{hint}</p> : null}
    </div>
  );
}

/**
 * Telefondagi `datetime-local` sanani brauzer tilida ko'rsatadi (masalan «12/08/2026, 07:49 PM») — ostida
 * aniq yozuv: «8-dekabr 2026, 19:49», 24 soatlik, Toshkent vaqti.
 */
function DateEcho({ value }: { value: string }) {
  return isTashkentTime(value) ? <span className="adm-promo-date-echo">{formatDateTime(value)} · Toshkent</span> : null;
}

interface PromotionFormProps {
  mode: 'create' | 'edit';
  initial: PromotionFormValues;
  /** Tahrirlanayotgan aksiya */
  promotion?: PromotionDetails;
  /** Nusxa manbasi */
  copiedFrom?: PromotionDetails;
}

function PromotionForm({ mode, initial, promotion, copiedFrom }: PromotionFormProps) {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const admin = useAdmin();
  // «Bannerlar» bo'limi faqat administratorga: menejer saqlagach «Ruxsat yoʻq» sahifasiga tushmasin
  const canAddBanner = canAccess(admin.role, SECTIONS.banners.roles);
  // Soniyalik taymer — faqat «Natija» ichida (forma har soniyada qayta chizilmasin)
  const now = useNow();
  const categories = useCategoryCatalog();
  const [form] = Form.useForm<PromotionFormValues>();
  const scrollToField = useScrollToField(form);
  const watched = Form.useWatch((all: PromotionFormValues) => all, { form, preserve: true });
  const values = useMemo(() => ({ ...initial, ...(watched ?? {}) }), [initial, watched]);
  const dirty = isDirty(initial, values);
  const { allowLeave } = useUnsavedChangesGuard(dirty);
  const preview = usePreview(values, promotion?.id);
  const image = useProductImage(preview.analysis?.sample[0]?.id);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const valueMemory = useRef(new Map<DiscountType, number | null>([[initial.type, initial.value]]));
  const lastType = useRef(initial.type);
  const datesHintId = useId();
  const outside = useMemo(() => browserOutsideTashkent(), []);
  const title = mode === 'edit' && promotion ? promotion.nameUz : 'Yangi aksiya';

  const onValuesChange = (changed: Partial<PromotionFormValues>, all: PromotionFormValues) => {
    // Tur almashsa — har turning o'z qiymati (20 % → «Yangi narx» 20 soʻm bo'lib qolmasin)
    if (changed.type && changed.type !== lastType.current) {
      valueMemory.current.set(lastType.current, all.value ?? null);
      lastType.current = changed.type;
      form.setFieldValue('value', valueMemory.current.get(changed.type) ?? null);
      // Qiymat xatosi yangi tur bo'yicha qayta tekshiriladi
      if (form.isFieldTouched('value')) void form.validateFields(['value']).catch(() => undefined);
    }
  };

  /**
   * Server maydon xatolari formaga. Ro'yxat ichidagi xato («productIds.3») — butun ro'yxat maydoniga
   * (`apiFieldName` → `['productIds']`): chiplar bitta maydon.
   */
  const applyServerErrors = (error: ApiError): boolean => {
    const known = error.fields
      .map(({ field, message: text }) => ({ name: apiFieldName(field)[0], text }))
      .filter((item): item is { name: keyof PromotionFormValues; text: string } => FORM_FIELDS.has(String(item.name)));
    if (!known.length) return false;
    form.setFields(known.map(({ name, text }) => ({ name, errors: [text] })));
    const first = known[0];
    if (first) scrollToField(first.name);
    return true;
  };

  const onFinish = async () => {
    if (busy.current) return;
    const current = { ...initial, ...form.getFieldsValue(true) } as PromotionFormValues;
    busy.current = true;
    setSaving(true);
    try {
      let saved: SavedPromotion | PromotionDetails;
      if (mode === 'edit' && promotion) {
        const changes = changedFields(initial, current);
        saved = Object.keys(changes).length ? await updatePromotion(promotion.id, changes) : promotion;
      } else {
        saved = await createPromotion(toInput(current));
      }
      allowLeave();
      if ('warnings' in saved) message.success(savedMessage(saved));
      navigate(current.addBanner && canAddBanner ? bannerForPromotionPath(saved.id) : promotionsListPath());
    } catch (error) {
      if (error instanceof ApiError && error.code === ErrorCode.Validation && applyServerErrors(error)) {
        message.error('Maydonlarni tekshiring');
      } else {
        message.error(errorMessage(error));
      }
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const saveButton = (
    <Button type="primary" loading={saving} onClick={() => form.submit()} className="adm-promo-save">
      Aksiyani saqlash
    </Button>
  );
  const cancelButton = <LinkButton to={promotionsListPath()}>Bekor qilish</LinkButton>;
  const valueSuffix = values.type === 'PERCENT' ? '%' : 'soʻm';

  return (
    <div className="adm-promo adm-promo-edit">
      <nav aria-label="Joylashuv" className="adm-promo-crumbs">
        <Link to={promotionsListPath()}>Aksiyalar</Link> › {mode === 'edit' ? 'Tahrirlash' : 'Yangi aksiya'}
      </nav>
      <PageHeader
        title={title}
        description={promotion && mode === 'edit' ? <StatusTag status={promotion.status} /> : undefined}
        actions={
          mobile ? undefined : (
            <>
              {cancelButton}
              {saveButton}
            </>
          )
        }
      />

      {copiedFrom ? (
        <Alert
          type="info"
          showIcon
          title={`«${copiedFrom.nameUz}» aksiyasidan nusxa — qoralama. Muddatni tanlab saqlang: saqlanmaguncha saytda yoʻq.`}
        />
      ) : null}
      {promotion?.status === 'ACTIVE' ? (
        <Alert type="info" showIcon title="Aksiya hozir faol — saqlangach oʻzgarishlar saytda darhol koʻrinadi." />
      ) : promotion?.status === 'DISABLED' ? (
        <Alert
          type="warning"
          showIcon
          title="«Saytda» oʻchiq — aksiya saytda koʻrinmaydi. Yoqish uchun roʻyxatdagi «Saytda» tugmasini bosing."
        />
      ) : null}

      <Form<PromotionFormValues>
        form={form}
        layout="vertical"
        initialValues={initial}
        onFinish={onFinish}
        onValuesChange={onValuesChange}
        requiredMark={false}
        className="adm-promo-form"
        noValidate
      >
        <div className="adm-promo-form__cols">
          <div className="adm-promo-form__main">
            <section className="adm-promo-section" aria-labelledby="promo-discount-title">
              <h2 id="promo-discount-title" className="adm-promo-section__title">
                Chegirma
              </h2>
              <Form.Item
                name="nameUz"
                label={
                  <>
                    Aksiya nomi <span className="adm-promo-label-note">(saytda banner va belgida chiqadi)</span>
                  </>
                }
                rules={[
                  { required: true, whitespace: true, message: 'Aksiya nomini kiriting' },
                  { max: PROMOTION_LIMITS.name, message: `Koʻpi bilan ${PROMOTION_LIMITS.name} belgi` },
                ]}
              >
                <Input maxLength={PROMOTION_LIMITS.name} autoComplete="off" />
              </Form.Item>
              <div className="adm-promo-grid">
                <Form.Item
                  name="nameRu"
                  label={
                    <>
                      Nomi ruscha <span className="adm-promo-label-note">(boʻsh boʻlsa — oʻzbekchasi)</span>
                    </>
                  }
                  rules={[{ max: PROMOTION_LIMITS.name, message: `Koʻpi bilan ${PROMOTION_LIMITS.name} belgi` }]}
                >
                  <Input maxLength={PROMOTION_LIMITS.name} autoComplete="off" lang="ru" />
                </Form.Item>
                <Form.Item
                  name="descriptionUz"
                  label={
                    <>
                      Qisqa tavsif <span className="adm-promo-label-note">(ixtiyoriy)</span>
                    </>
                  }
                  rules={[
                    { max: PROMOTION_LIMITS.description, message: `Koʻpi bilan ${PROMOTION_LIMITS.description} belgi` },
                  ]}
                >
                  <Input maxLength={PROMOTION_LIMITS.description} autoComplete="off" />
                </Form.Item>
              </div>
              <Form.Item
                name="descriptionRu"
                label={
                  <>
                    Tavsif ruscha <span className="adm-promo-label-note">(ixtiyoriy)</span>
                  </>
                }
                rules={[
                  { max: PROMOTION_LIMITS.description, message: `Koʻpi bilan ${PROMOTION_LIMITS.description} belgi` },
                ]}
              >
                <Input maxLength={PROMOTION_LIMITS.description} autoComplete="off" lang="ru" />
              </Form.Item>
              <Form.Item name="type" label="Chegirma turi">
                <TypeSwitch />
              </Form.Item>
              <div className="adm-promo-grid">
                <Form.Item
                  name="value"
                  label={VALUE_LABEL[values.type]}
                  dependencies={['type']}
                  rules={[
                    ({ getFieldValue }) => ({
                      validator: async (_, value: number | null) => {
                        const error = valueError(getFieldValue('type') as DiscountType, value);
                        if (error) throw new Error(error);
                      },
                    }),
                  ]}
                >
                  <InputNumber<number>
                    className="adm-promo-value"
                    controls={false}
                    inputMode="numeric"
                    precision={0}
                    suffix={valueSuffix}
                    formatter={(value) =>
                      value === undefined || value === null || `${value}` === ''
                        ? ''
                        : `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
                    }
                    parser={(text) => {
                      const digits = (text ?? '').replace(/\D/g, '').slice(0, 10);
                      return digits === '' ? (null as unknown as number) : Number(digits);
                    }}
                  />
                </Form.Item>
                <Form.Item
                  name="rounding"
                  label="Yaxlitlash"
                  extra={values.type === 'FIXED_PRICE' ? 'Yangi narx ham shu songacha yaxlitlanadi' : undefined}
                >
                  <Select options={ROUNDING_OPTIONS} />
                </Form.Item>
              </div>
            </section>

            <section className="adm-promo-section" aria-labelledby="promo-scope-title">
              <h2 id="promo-scope-title" className="adm-promo-section__title">
                Qaysi mahsulotlarga
              </h2>
              <Form.Item name="scope" noStyle>
                <ScopeCards />
              </Form.Item>
              <Form.Item
                name="productIds"
                hidden={values.scope !== 'PRODUCTS'}
                dependencies={['scope']}
                className="adm-promo-chips-item"
                rules={[
                  ({ getFieldsValue }) => ({
                    validator: async () => {
                      const all = { ...initial, ...getFieldsValue(true) } as PromotionFormValues;
                      const error = scopeError(all);
                      if (error?.field === 'productIds') throw new Error(error.message);
                    },
                  }),
                ]}
              >
                <ProductSelection />
              </Form.Item>
              <Form.Item
                name="categoryIds"
                hidden={values.scope !== 'CATEGORIES'}
                dependencies={['scope']}
                className="adm-promo-chips-item"
                rules={[
                  ({ getFieldsValue }) => ({
                    validator: async () => {
                      const all = { ...initial, ...getFieldsValue(true) } as PromotionFormValues;
                      const error = scopeError(all);
                      if (error?.field === 'categoryIds') throw new Error(error.message);
                    },
                  }),
                ]}
              >
                <CategorySelection catalog={categories} />
              </Form.Item>
              {values.scope === 'ALL' ? (
                <p className="adm-promo-muted">Doʻkondagi hamma mahsulotlarga — yangi qoʻshilganlariga ham.</p>
              ) : null}
            </section>

            <section className="adm-promo-section" aria-labelledby="promo-period-title">
              <h2 id="promo-period-title" className="adm-promo-section__title">
                Muddat <span className="adm-promo-section__note">· Toshkent vaqti</span>
              </h2>
              <div className="adm-promo-grid">
                <div className="adm-promo-date-cell">
                  <Form.Item
                    name="startsAt"
                    label="Boshlanishi"
                    extra={mobile ? <DateEcho value={values.startsAt} /> : undefined}
                    rules={[
                      { required: true, message: 'Boshlanish vaqtini tanlang' },
                      {
                        validator: async (_, value: string) => {
                          if (value && !isTashkentTime(value)) throw new Error(DATE_TIME_FORMAT_ERROR);
                        },
                      },
                    ]}
                  >
                    <TashkentDateTime native={mobile} placeholder="Sana va vaqt" hintId={datesHintId} />
                  </Form.Item>
                  {/* Yorliq (label) ichida emas: maydon nomi «Boshlanishi» bo'lib qolsin */}
                  <Button
                    type="link"
                    size="small"
                    className="adm-promo-now"
                    onClick={() => {
                      form.setFieldValue('startsAt', tashkentNow());
                      // Tugash hali bo'sh bo'lsa — «Tugash vaqtini tanlang» oldindan chiqmasin
                      const fields = form.getFieldValue('endsAt') ? ['startsAt', 'endsAt'] : ['startsAt'];
                      void form.validateFields(fields as (keyof PromotionFormValues)[]).catch(() => undefined);
                    }}
                  >
                    Hozirdan
                  </Button>
                </div>
                <Form.Item
                  name="endsAt"
                  label="Tugashi"
                  extra={mobile ? <DateEcho value={values.endsAt} /> : undefined}
                  dependencies={['startsAt']}
                  rules={[
                    { required: true, message: 'Tugash vaqtini tanlang' },
                    ({ getFieldValue }) => ({
                      validator: async (_, value: string) => {
                        if (!value) return;
                        if (!isTashkentTime(value)) throw new Error(DATE_TIME_FORMAT_ERROR);
                        const order = endsAtError(getFieldValue('startsAt') as string, value);
                        if (order) throw new Error(order);
                        if (mode === 'create' && tashkentToMs(value) <= Date.now()) {
                          throw new Error('Tugash vaqti oʻtib ketgan');
                        }
                      },
                    }),
                  ]}
                >
                  <TashkentDateTime native={mobile} placeholder="Sana va vaqt" hintId={datesHintId} />
                </Form.Item>
              </div>
              <p id={datesHintId} className="adm-promo-muted">
                Aksiya belgilangan vaqtda oʻzi yoqiladi va oʻzi oʻchadi. Vaqt — Toshkent vaqti (UTC+5)
                {outside ? `, kompyuteringiz soatidan farq qiladi: hozir Toshkentda ${tashkentClock(now)}` : ''}.
              </p>
              <div className="adm-promo-options">
                <Form.Item name="showTimer" valuePropName="checked" noStyle>
                  <OptionRow>Mahsulot sahifasida taymer koʻrsatish</OptionRow>
                </Form.Item>
                <Form.Item name="showOnHome" valuePropName="checked" noStyle>
                  <OptionRow>Bosh sahifadagi «Aksiyalar» blokiga chiqarish</OptionRow>
                </Form.Item>
                {canAddBanner ? (
                  <Form.Item name="addBanner" valuePropName="checked" noStyle>
                    <OptionRow hint="Saqlangach «Bannerlar» boʻlimi ochiladi — banner rasmini yuklab, shu aksiyaga bogʻlaysiz.">
                      Bosh sahifaga banner qoʻshish
                    </OptionRow>
                  </Form.Item>
                ) : null}
              </div>
            </section>
          </div>

          <div className="adm-promo-form__side">
            <ResultPanel
              preview={preview}
              values={values}
              image={image}
              status={mode === 'edit' ? promotion?.status : undefined}
              onRetry={preview.retry}
            />
            {mobile ? (
              <div className="adm-promo-mobile-save">
                {saveButton}
                {cancelButton}
              </div>
            ) : null}
            <OtherPromotions excludeId={promotion?.id} categories={categories} now={now} />
          </div>
        </div>
      </Form>
    </div>
  );
}

type Source =
  { status: 'loading' } | { status: 'ready'; promotion: PromotionDetails } | { status: 'error'; error: unknown };

/** Tahrirlanadigan yoki nusxa olinadigan aksiya. Manzil boshqa aksiyaga o'zgarsa — eski javob ko'rsatilmaydi */
function useSource(id: number | null): Source & { retry(): void } {
  const [state, setState] = useState<{ id: number | null; source: Source }>({
    id: null,
    source: { status: 'loading' },
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (id === null) return;
    const controller = new AbortController();
    fetchPromotion(id, controller.signal).then(
      (promotion) => setState({ id, source: { status: 'ready', promotion } }),
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setState({ id, source: { status: 'error', error } });
      },
    );
    return () => controller.abort();
  }, [id, attempt]);
  const retry = () => {
    setState({ id: null, source: { status: 'loading' } });
    setAttempt((value) => value + 1);
  };
  return { ...(state.id === id ? state.source : { status: 'loading' }), retry };
}

function LoadError({ error, onRetry }: { error: unknown; onRetry(): void }) {
  const notFound = error instanceof ApiError && error.code === ErrorCode.NotFound;
  return (
    <div className="adm-promo">
      <PageHeader title={notFound ? 'Aksiya topilmadi' : 'Aksiya yuklanmadi'} />
      <Result
        status={notFound ? '404' : 'warning'}
        title={notFound ? 'Aksiya topilmadi' : 'Aksiya yuklanmadi'}
        subTitle={notFound ? 'U oʻchirilgan boʻlishi mumkin.' : errorMessage(error)}
        extra={[
          notFound ? null : (
            <Button key="retry" type="primary" onClick={onRetry}>
              Qayta yuklash
            </Button>
          ),
          <LinkButton key="list" to={promotionsListPath()}>
            Aksiyalarga qaytish
          </LinkButton>,
        ]}
      />
    </div>
  );
}

function Loading() {
  return (
    <div className="adm-promo adm-promo-loading">
      <Spin />
    </div>
  );
}

/**
 * Aksiya formasi (ADM-08; maket: AdminPromo): `/promotions/new` (yangi; `?products=1,2` — «Chegirma berish»dan,
 * `?copy=5` — nusxa) va `/promotions/:id` (tahrirlash).
 */
export default function PromotionFormPage() {
  const { id: idParam } = useParams();
  const [params] = useSearchParams();
  const editId = idParam !== undefined && /^\d{1,9}$/.test(idParam) && Number(idParam) > 0 ? Number(idParam) : null;
  const copyId = idParam === undefined ? parseCopyId(params) : null;
  const productIds = useMemo(() => parsePromotionProducts(params), [params]);
  const source = useSource(editId ?? copyId);

  if (idParam !== undefined && editId === null) {
    return <LoadError error={new ApiError(404, { code: ErrorCode.NotFound })} onRetry={() => undefined} />;
  }
  if (editId === null && copyId === null) {
    return <PromotionForm key={`new:${productIds.join(',')}`} mode="create" initial={emptyValues(productIds)} />;
  }
  if (source.status === 'loading') return <Loading />;
  if (source.status === 'error') return <LoadError error={source.error} onRetry={source.retry} />;
  const { promotion } = source;
  return editId !== null ? (
    <PromotionForm
      key={`edit:${promotion.id}:${promotion.updatedAt}`}
      mode="edit"
      initial={valuesFromPromotion(promotion)}
      promotion={promotion}
    />
  ) : (
    <PromotionForm
      key={`copy:${promotion.id}`}
      mode="create"
      initial={valuesFromPromotion(promotion, { copy: true })}
      copiedFrom={promotion}
    />
  );
}
