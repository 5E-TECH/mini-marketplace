import { LeftOutlined } from '@ant-design/icons';
import { Alert, App, Button, Form, Input, Segmented, Select, Switch } from 'antd';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  BANNER_LIMITS,
  createBanner,
  deleteBanner,
  updateBanner,
  type Banner,
  type BannerTargetType,
  type TargetOption,
} from '@/api/banners';
import { ApiError, errorMessage } from '@/api/client';
import { ErrorCode } from '@/api/types';
import { DATE_TIME_FORMAT_ERROR } from '@/components/date-time-text';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { useScrollToField } from '@/hooks/useScrollToField';
import {
  bannerToValues,
  changedFields,
  emptyBannerValues,
  formFieldOf,
  sameBannerInput,
  TARGET_TYPES,
  valuesToInput,
  type BannerFormValues,
} from './banner-form';
import { BannerImageField } from './BannerImageField';
import { BannerPreview } from './BannerPreview';
import { StateBadge } from './StateBadge';
import { ColorField } from './ColorField';
import { parseColor } from './color';
import { DateTimeField } from './DateTimeField';
import { deadCategoryTarget, linkProblem } from './link';
import { BANNERS_PATH, bannerEditPath, leavesEditor, type EditorTarget } from './paths';
import { TARGET_NOTE_HINT, TargetSelect } from './TargetSelect';
import { bannerStateOf, formatDateTime, isLocalDateTime, tashkentToMs } from './time';

export interface BannerEditorProps {
  target: EditorTarget;
  /** Tahrirlanayotgan banner (yangi bo'lsa — null) */
  banner: Banner | null;
  mobile: boolean;
  /** Saqlandi: ro'yxatda yangilanadi (yangi — oxiriga qo'shiladi) */
  onSaved(banner: Banner, created: boolean): void;
  onDeleted(id: number): void;
  /** Bosh sahifada slayder bloki yashirin — bannerlar saytda chiqmaydi */
  sliderHidden?: boolean;
}

const TARGET_FIELD = { PROMOTION: 'promotionId', CATEGORY: 'categoryId', PRODUCT: 'productId' } as const;

/** Yozilgan sana tushunilmagan (DateTimeField matnni qiymat qilib beradi) — saqlanmaydi, xato maydon ostida */
const typedDateRule = (_: unknown, value: string | null) =>
  value && !isLocalDateTime(value) ? Promise.reject(new Error(DATE_TIME_FORMAT_ERROR)) : Promise.resolve();

/** Yashirin yoki yo'q kategoriyaga olib boradigan banner saytda chiqmaydi (API `/site/home`, a3-rv-R2) */
const DEAD_TARGET_NOTE = {
  HIDDEN: 'Kategoriya saytda yashirin — banner saytda chiqmaydi',
  MISSING: 'Kategoriya topilmadi — banner saytda chiqmaydi',
} as const;

/** Saqlangan banner saytda qachon ko'rinadi — xabar uchun */
function siteNote(saved: Banner, sliderHidden: boolean): string {
  const state = bannerStateOf(
    { isActive: saved.isActive, startsAt: saved.startsAtLocal, endsAt: saved.endsAtLocal },
    Date.now(),
  );
  if (state === 'DISABLED') return 'Oʻchirilgan — saytda koʻrinmaydi';
  if (state === 'ENDED') return 'Muddati tugagan — saytda koʻrinmaydi';
  const dead = deadCategoryTarget(saved);
  if (dead) return DEAD_TARGET_NOTE[dead];
  if (state === 'SCHEDULED' && saved.startsAtLocal) return `Saytda ${formatDateTime(saved.startsAtLocal)} dan chiqadi`;
  return sliderHidden ? 'Slayder bloki yashirin — saytda chiqmaydi' : 'Saytda 1 daqiqa ichida koʻrinadi';
}

const trimmedMax = (max: number) => ({
  validator: (_: unknown, value: string | undefined) =>
    (value ?? '').trim().length > max ? Promise.reject(new Error(`Koʻpi bilan ${max} belgi`)) : Promise.resolve(),
});

/**
 * Banner formasi: desktopda ro'yxat yonidagi panel, telefonda alohida ko'rinish (pastda «Saqlash» paneli).
 * Matnlar uz/ru, tugma, manzil (aksiya, kategoriya, mahsulot yoki havola), desktop va mobil rasm, muddat,
 * fon rangi; holat va saytdagi ko'rinish jonli. Saqlanmagan o'zgarish bilan boshqa bannerga, ro'yxatga yoki
 * boshqa sahifaga o'tishda so'raladi.
 */
export function BannerEditor({ target, banner, mobile, onSaved, onDeleted, sliderHidden = false }: BannerEditorProps) {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const [form] = Form.useForm<BannerFormValues>();
  const scrollToField = useScrollToField(form);
  const headingId = useId();
  const datesHintId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formErrorRef = useRef<HTMLDivElement>(null);
  const [initial, setInitial] = useState<BannerFormValues>(() =>
    banner ? bannerToValues(banner) : emptyBannerValues(target.mode === 'new' ? target.promotionId : null),
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewLang, setPreviewLang] = useState<'uz' | 'ru'>('uz');
  const [targetOption, setTargetOption] = useState<TargetOption | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const savedBanner = useRef(banner);
  // Panel yopilgandan keyin kelgan javob foydalanuvchini qaytarib olib kelmasin
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const values = Form.useWatch((all: BannerFormValues) => all, { form, preserve: true }) as
    BannerFormValues | undefined;
  // Forma hali ulanmagan bo'lsa `useWatch` bo'sh obyekt beradi — boshlang'ich qiymatlar ustiga qo'yiladi
  const current = useMemo(() => ({ ...initial, ...values }), [initial, values]);
  const initialInput = useMemo(() => valuesToInput(initial), [initial]);
  const dirty = !sameBannerInput(valuesToInput(current), initialInput);
  const { allowLeave } = useUnsavedChangesGuard(dirty, { shouldBlock: leavesEditor });

  // Panel ochilganda fokus sarlavhaga (klaviatura va ekran o'quvchisi uchun)
  useEffect(() => {
    const heading = headingRef.current;
    if (!heading) return;
    if (mobile) {
      heading.focus();
      window.scrollTo(0, 0);
      return;
    }
    // Yon panel oldingi bannerdagi joyida qolmasin; 900–1199 px da panel kartalar ustida — sarlavha ko'rinsin
    const aside = heading.closest('.adm-bnr-aside');
    if (aside) aside.scrollTop = 0;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView?.({ block: 'nearest' });
    // faqat ochilganda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Saqlash xatosi formaning oxirida — telefonda u ekrandan tashqarida qoladi
  useEffect(() => {
    if (formError) formErrorRef.current?.scrollIntoView?.({ block: 'center' });
  }, [formError]);

  // Holat (Rejalashtirilgan → Faol) daqiqa sayin yangilanadi
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const state = bannerStateOf({ isActive: current.isActive, startsAt: current.startsAt, endsAt: current.endsAt }, now);
  const editing = target.mode === 'edit';
  const title = editing ? `Tahrirlash · ${initial.titleUz || 'banner'}` : 'Yangi banner';
  // Telefonda panel alohida ko'rinish — sarlavhasi sahifa sarlavhasi (h1, brauzer tabi ham)
  const Heading = mobile ? 'h1' : 'h2';
  useDocumentTitle(mobile ? title : 'Bannerlar');
  const targetType = current.targetType;
  const targetUnchanged =
    banner !== null &&
    targetType === banner.targetType &&
    current.promotionId === initial.promotionId &&
    current.categoryId === initial.categoryId &&
    current.productId === initial.productId &&
    current.url === initial.url;
  const targetMissing = targetUnchanged && banner?.warnings.some((warning) => warning.code === 'TARGET_MISSING');
  // Yashirin kategoriyaga olib boradi — banner saytda chiqmaydi, kategoriya ko'rsatilsa qaytadi (a3-rv-R2). «Kategoriya» —
  // tanlangan variant izohidan (yangi tanlansa ham), «Boshqa havola» /catalog/… — saqlangan bannerning API ogohlantirishidan
  const targetHidden =
    targetType === 'CATEGORY'
      ? Boolean(targetOption?.note)
      : targetType === 'URL' &&
        targetUnchanged &&
        Boolean(banner?.warnings.some((warning) => warning.code === 'TARGET_HIDDEN'));
  // Saqlangan «Kategoriya» yoki «Boshqa havola» /catalog/… dagi kategoriya yo'q — banner saytda umuman chiqmaydi
  // (aksiya va mahsulot bannerida esa chiqadi, faqat bosilmaydi)
  const categoryMissing = targetUnchanged && banner !== null && deadCategoryTarget(banner) === 'MISSING';
  // Sayt (API bannerPath): nashr etilmagan mahsulot yoki o'chirilgan manzil — banner bosilmaydi, tugma chiqmaydi
  const productUnpublished = targetType === 'PRODUCT' && Boolean(targetOption?.note);
  const hasLink =
    !targetMissing &&
    !productUnpublished &&
    (targetType === 'URL'
      ? Boolean(current.url.trim()) && !linkProblem(current.url)
      : Boolean(
          targetType === 'PROMOTION'
            ? current.promotionId
            : targetType === 'CATEGORY'
              ? current.categoryId
              : current.productId,
        ));
  const titleUz = current.titleUz.trim();
  const titleRu = current.titleRu.trim();
  const buttonUz = current.buttonTextUz.trim();
  const buttonRu = current.buttonTextRu.trim();
  const ruMissing = [!titleRu && titleUz ? 'sarlavha' : null, buttonUz && !buttonRu ? 'tugma matni' : null].filter(
    Boolean,
  ) as string[];
  const previewTitle = previewLang === 'ru' ? titleRu || titleUz : titleUz;
  // Sayt: tugma o'zbekcha matni bo'lmasa ikkala tilda ham chiqmaydi; ruschasi bo'lmasa — o'zbekchasi
  const previewButton = hasLink && buttonUz ? (previewLang === 'ru' ? buttonRu || buttonUz : buttonUz) : null;

  const save = async () => {
    if (uploads > 0) {
      message.info('Rasm yuklanmoqda — tugashini kuting');
      return;
    }
    const input = valuesToInput(form.getFieldsValue(true) as BannerFormValues);
    setSaving(true);
    setFormError(null);
    try {
      const saved =
        editing && banner
          ? await updateBanner(banner.id, changedFields(input, initialInput))
          : await createBanner(input);
      const note = `${editing ? 'Banner saqlandi' : 'Banner qoʻshildi'}. ${siteNote(saved, sliderHidden)}`;
      if (!alive.current) {
        // Panel yopilgan (boshqa sahifaga o'tilgan): ro'yxat yangilanadi, lekin hech qayerga o'tilmaydi
        onSaved(saved, !editing);
        message.success(note);
        return;
      }
      savedBanner.current = saved;
      const next = bannerToValues(saved);
      setInitial(next);
      form.setFieldsValue(next);
      onSaved(saved, !editing);
      message.success(note);
      if (!editing) {
        allowLeave();
        navigate(bannerEditPath(saved.id), { replace: true });
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404 && editing) {
        setFormError('Banner topilmadi — boshqa oynada oʻchirilgan boʻlishi mumkin. Roʻyxatni yangilang');
      } else if (error instanceof ApiError && error.fields.length) {
        const known = error.fields.flatMap(({ field, message: text }) => {
          const name = formFieldOf(field);
          return name ? [{ name, errors: [text] }] : [];
        });
        form.setFields(known);
        if (known[0]) scrollToField(known[0].name);
        const unknown = error.fields.filter(({ field }) => !formFieldOf(field));
        if (unknown.length || !known.length)
          setFormError(unknown.map((item) => item.message).join('. ') || error.message);
      } else {
        setFormError(errorMessage(error));
      }
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!banner) return;
    modal.confirm({
      title: 'Bannerni oʻchirasizmi?',
      content: `«${banner.titleUz}» saytdan va roʻyxatdan oʻchadi, buni qaytarib boʻlmaydi. Vaqtincha yashirish uchun «Saytda yoqilgan» ni oʻchiring.`,
      okText: 'Oʻchirish',
      cancelText: 'Bekor qilish',
      okButtonProps: { danger: true },
      // Oyna yopilgach fokus o'chirilgan tugmaga emas — sahifa «Banner qoʻshish» ga qaytaradi
      focusable: { autoFocusButton: 'cancel', focusTriggerAfterClose: false },
      onOk: async () => {
        setDeleting(true);
        try {
          await deleteBanner(banner.id);
        } catch (error) {
          // Boshqa oynada allaqachon o'chirilgan — natija bir xil
          if (!(error instanceof ApiError && error.code === ErrorCode.NotFound)) {
            setDeleting(false);
            message.error(errorMessage(error));
            return;
          }
        }
        setDeleting(false);
        allowLeave();
        onDeleted(banner.id);
        message.success('Banner oʻchirildi');
        navigate(BANNERS_PATH);
      },
    });
  };

  const close = () => navigate(BANNERS_PATH);
  const busy = saving || deleting;

  const targetField = (type: BannerTargetType) => {
    if (type === 'URL') {
      return (
        <Form.Item
          name="url"
          label="Havola"
          rules={[
            { required: true, whitespace: true, message: 'Havolani kiriting' },
            {
              validator: (_, value: string) =>
                linkProblem(value) ? Promise.reject(new Error(linkProblem(value)!)) : Promise.resolve(),
            },
          ]}
          extra="Sayt ichida — /promotions, tashqi — https://…"
        >
          <Input inputMode="url" autoComplete="off" spellCheck={false} placeholder="/promotions" />
        </Form.Item>
      );
    }
    const name = type === 'PROMOTION' ? 'promotionId' : type === 'CATEGORY' ? 'categoryId' : 'productId';
    const label = type === 'PROMOTION' ? 'Aksiya' : type === 'CATEGORY' ? 'Kategoriya' : 'Mahsulot';
    const note = targetOption?.note;
    return (
      <Form.Item
        name={name}
        label={label}
        rules={[{ required: true, message: `${label}ni tanlang` }]}
        extra={note ? <span className="adm-bnr-warn-text">{TARGET_NOTE_HINT[type](note)}</span> : undefined}
      >
        <TargetSelect
          key={type}
          type={type}
          currentValue={banner && banner.targetType === type ? banner[TARGET_FIELD[type]] : null}
          currentLabel={banner && banner.targetType === type ? banner.target.name : null}
          onOption={setTargetOption}
        />
      </Form.Item>
    );
  };

  const actions = (
    <>
      <Button type="primary" htmlType="submit" loading={saving} disabled={busy || (editing && !dirty)}>
        {editing ? 'Saqlash' : 'Banner qoʻshish'}
      </Button>
      <Button onClick={close} disabled={busy}>
        {mobile ? 'Bekor qilish' : 'Yopish'}
      </Button>
    </>
  );

  return (
    <section aria-labelledby={headingId} className={`adm-bnr-editor${mobile ? ' adm-bnr-editor--mobile' : ''}`}>
      <div className="adm-bnr-editor__head">
        {mobile ? (
          <Button
            type="text"
            className="adm-bnr-back"
            icon={<LeftOutlined />}
            onClick={close}
            aria-label="Orqaga, bannerlar roʻyxatiga"
          />
        ) : null}
        <Heading id={headingId} ref={headingRef} tabIndex={-1} className="adm-bnr-editor__title">
          {title}
        </Heading>
        <StateBadge state={state} />
      </div>

      <Form<BannerFormValues>
        form={form}
        layout="vertical"
        initialValues={initial}
        onFinish={() => void save()}
        requiredMark="optional"
        disabled={busy}
        className="adm-bnr-form"
      >
        <div className="adm-bnr-switch-row">
          <Form.Item name="isActive" valuePropName="checked" noStyle>
            <Switch id="banner-active" aria-describedby="banner-state-hint" />
          </Form.Item>
          <label htmlFor="banner-active">Saytda yoqilgan</label>
        </div>
        <p id="banner-state-hint" className="adm-bnr-hint">
          {state === 'SCHEDULED' && isLocalDateTime(current.startsAt)
            ? `Rejalashtirilgan: saytda ${formatDateTime(current.startsAt)} dan chiqadi (Toshkent)`
            : state === 'ENDED'
              ? 'Muddati tugagan — saytda koʻrinmaydi. Tugash vaqtini oʻzgartiring yoki boʻshating'
              : state === 'DISABLED'
                ? 'Oʻchirilgan — saytda koʻrinmaydi'
                : isLocalDateTime(current.endsAt)
                  ? `Saytda ${formatDateTime(current.endsAt)} gacha`
                  : current.endsAt
                    ? 'Tugash vaqti tushunilmadi — maydondagi xatoni toʻgʻrilang'
                    : 'Saytda muddatsiz koʻrinadi'}
        </p>
        {(targetHidden || categoryMissing) && (state === 'ACTIVE' || state === 'SCHEDULED') ? (
          <p className="adm-bnr-hint adm-bnr-warn-text">{DEAD_TARGET_NOTE[targetHidden ? 'HIDDEN' : 'MISSING']}</p>
        ) : null}
        {sliderHidden && (state === 'ACTIVE' || state === 'SCHEDULED') ? (
          <p className="adm-bnr-hint adm-bnr-warn-text">
            Slayder bloki bosh sahifada yashirin — banner saytda chiqmaydi («Bosh sahifa bloklari»da yoqing)
          </p>
        ) : null}

        <Form.Item
          name="titleUz"
          label="Sarlavha (UZ)"
          required
          rules={[
            { required: true, whitespace: true, message: 'Sarlavhani kiriting' },
            trimmedMax(BANNER_LIMITS.title),
          ]}
        >
          <Input maxLength={BANNER_LIMITS.title + 20} autoComplete="off" />
        </Form.Item>
        <Form.Item name="titleRu" label="Sarlavha (RU)" rules={[trimmedMax(BANNER_LIMITS.title)]}>
          <Input maxLength={BANNER_LIMITS.title + 20} autoComplete="off" lang="ru" />
        </Form.Item>

        <div className="adm-bnr-grid2">
          <Form.Item name="buttonTextUz" label="Tugma matni (UZ)" rules={[trimmedMax(BANNER_LIMITS.buttonText)]}>
            <Input maxLength={BANNER_LIMITS.buttonText + 10} autoComplete="off" placeholder="Aksiyani koʻrish" />
          </Form.Item>
          <Form.Item name="buttonTextRu" label="Tugma matni (RU)" rules={[trimmedMax(BANNER_LIMITS.buttonText)]}>
            <Input
              maxLength={BANNER_LIMITS.buttonText + 10}
              autoComplete="off"
              lang="ru"
              placeholder="Смотреть акцию"
            />
          </Form.Item>
        </div>
        {ruMissing.length ? (
          <Alert
            type="warning"
            role="status"
            showIcon
            className="adm-bnr-alert"
            title={`Ruscha ${ruMissing.join(' va ')} yoʻq — rus tilidagi saytda oʻzbekchasi chiqadi`}
          />
        ) : null}
        {!buttonUz && buttonRu ? (
          <Alert
            type="warning"
            role="status"
            showIcon
            className="adm-bnr-alert"
            title="Tugma matni (UZ) boʻsh — saytda tugma ikkala tilda ham chiqmaydi"
          />
        ) : null}

        <div className="adm-bnr-grid2 adm-bnr-grid2--target">
          <Form.Item name="targetType" label="Qayerga olib boradi" rules={[{ required: true }]}>
            <Select
              options={TARGET_TYPES}
              onChange={() => {
                setTargetOption(null);
                form.setFields([
                  { name: 'promotionId', errors: [] },
                  { name: 'categoryId', errors: [] },
                  { name: 'productId', errors: [] },
                  { name: 'url', errors: [] },
                ]);
              }}
            />
          </Form.Item>
          {targetField(targetType)}
        </div>
        {targetMissing ? (
          <Alert
            type="warning"
            role="status"
            showIcon
            className="adm-bnr-alert"
            title={
              !categoryMissing
                ? 'Banner hozir hech qayerga olib bormaydi: manzil oʻchirilgan yoki saytda yoʻq. Boshqasini tanlang'
                : targetType === 'URL'
                  ? 'Havoladagi kategoriya topilmadi — banner saytda chiqmaydi. Havolani toʻgʻrilang'
                  : 'Kategoriya topilmadi — banner saytda chiqmaydi. Boshqasini tanlang'
            }
          />
        ) : null}
        {targetType === 'URL' && targetHidden ? (
          <Alert
            type="warning"
            role="status"
            showIcon
            className="adm-bnr-alert"
            title="Havoladagi kategoriya saytda yashirin — banner saytda chiqmaydi. Kategoriya koʻrsatilsa, banner qaytadi"
          />
        ) : null}
        {hasLink && !buttonUz ? (
          <p className="adm-bnr-hint">Tugma matni boʻsh — saytda tugma chiqmaydi, butun banner bosiladi</p>
        ) : null}

        <fieldset className="adm-bnr-fieldset">
          <legend>Rasmlar</legend>
          <div className="adm-bnr-images">
            <Form.Item
              name="desktopImage"
              label="Desktop"
              required
              rules={[{ required: true, message: 'Desktop rasmni yuklang' }]}
              className="adm-bnr-images__desktop"
            >
              <BannerImageField kind="desktop" onBusyChange={(on) => setUploads((count) => count + (on ? 1 : -1))} />
            </Form.Item>
            <Form.Item
              name="mobileImage"
              label="Mobil"
              className="adm-bnr-images__mobile"
              extra={current.mobileImage ? undefined : 'Boʻlmasa telefonda desktop rasmi qirqib koʻrsatiladi'}
            >
              <BannerImageField kind="mobile" onBusyChange={(on) => setUploads((count) => count + (on ? 1 : -1))} />
            </Form.Item>
          </div>
        </fieldset>

        <div className="adm-bnr-grid2 adm-bnr-grid2--dates">
          <Form.Item name="startsAt" label="Boshlanishi" rules={[{ validator: typedDateRule }]}>
            <DateTimeField native={mobile} placeholder="Darhol" defaultTime="00:00" aria-describedby={datesHintId} />
          </Form.Item>
          <Form.Item
            name="endsAt"
            label="Tugashi"
            dependencies={['startsAt']}
            rules={[
              { validator: typedDateRule },
              ({ getFieldValue }) => ({
                validator: (_, value: string | null) => {
                  const start = getFieldValue('startsAt') as string | null;
                  if (value && start && tashkentToMs(value) <= tashkentToMs(start)) {
                    return Promise.reject(new Error('Tugash vaqti boshlanishdan keyin boʻlishi kerak'));
                  }
                  return Promise.resolve();
                },
              }),
            ]}
          >
            <DateTimeField native={mobile} placeholder="Muddatsiz" defaultTime="23:59" aria-describedby={datesHintId} />
          </Form.Item>
        </div>
        <p id={datesHintId} className="adm-bnr-hint adm-bnr-hint--tight">
          Toshkent vaqti. Boʻsh — darhol / muddatsiz; saytda muddat boʻyicha oʻzi chiqadi va yoʻqoladi.
        </p>

        <Form.Item
          name="backgroundColor"
          label="Fon rangi"
          rules={[
            {
              validator: (_, value: string) =>
                !value?.trim() || parseColor(value)
                  ? Promise.resolve()
                  : Promise.reject(new Error('Rang #RRGGBB koʻrinishida, masalan #1F3A2E')),
            },
          ]}
        >
          <ColorField />
        </Form.Item>

        <div className="adm-bnr-preview-block">
          <div className="adm-bnr-preview-block__head">
            <span className="adm-bnr-label">Saytda koʻrinishi</span>
            <Segmented
              size="small"
              value={previewLang}
              onChange={(value) => setPreviewLang(value as 'uz' | 'ru')}
              options={[
                { value: 'uz', label: 'UZ' },
                { value: 'ru', label: 'RU' },
              ]}
              aria-label="Koʻrinish tili"
            />
          </div>
          <BannerPreview
            size="large"
            title={previewTitle}
            buttonText={previewButton}
            backgroundColor={parseColor(current.backgroundColor)}
            imageUrl={(current.mobileImage ?? current.desktopImage)?.thumbnailUrl}
            label={`Banner koʻrinishi (${previewLang.toUpperCase()}): ${previewTitle || 'sarlavhasiz'}`}
          />
          {previewLang === 'ru' && ruMissing.length ? (
            <p className="adm-bnr-hint">Ruscha {ruMissing.join(' va ')} oʻrnida oʻzbekchasi koʻrsatilgan</p>
          ) : null}
        </div>

        {formError ? (
          <div ref={formErrorRef}>
            <Alert type="error" showIcon role="alert" className="adm-bnr-alert" title={formError} />
          </div>
        ) : null}

        <div className={mobile ? 'adm-bnr-actionbar' : 'adm-bnr-actions'}>
          {actions}
          {editing && !mobile ? (
            <Button danger type="text" onClick={remove} disabled={busy} className="adm-bnr-delete">
              Oʻchirish
            </Button>
          ) : null}
        </div>
        {editing && mobile ? (
          <Button danger block onClick={remove} disabled={busy} className="adm-bnr-delete-mobile">
            Bannerni oʻchirish
          </Button>
        ) : null}
        <span className="sr-only" aria-live="polite">
          {saving ? 'Saqlanmoqda' : ''}
        </span>
      </Form>
    </section>
  );
}
