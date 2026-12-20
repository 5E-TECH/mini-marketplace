import { App, Button, Form, Input, Select, Space, type InputRef } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { BlockerFunction } from 'react-router';
import { ApiError, errorMessage } from '@/api/client';
import {
  CATEGORY_KEYWORDS_MAX,
  CATEGORY_NAME_MAX,
  CATEGORY_SEO_DESCRIPTION_MAX,
  CATEGORY_SEO_TITLE_MAX,
  createCategory,
  updateCategory,
  type AdminCategory,
  type CategoryInput,
} from '@/api/categories';
import { apiFieldName, useScrollToField } from '@/hooks/useScrollToField';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { IconField, type IconValue } from './IconField';
import { CloseIcon, PlusIcon, TrashIcon } from './icons';
import { normalizeSlugInput, slugify, slugProblem } from './slug';
import { bannersLeavingSite, flatten, slugOwner } from './tree';
import { useDeleteCategory } from './useDeleteCategory';
import { useHideCategory } from './useHideCategory';

/** «Ota kategoriya» ro'yxatida asosiy (1-daraja) */
const ROOT = 0;

/** «Qidiruv va Google» matnlari: formada satr, API'ga bo'sh — `null` */
const TEXT_FIELDS = ['searchKeywords', 'seoTitleUz', 'seoTitleRu', 'seoDescriptionUz', 'seoDescriptionRu'] as const;
type TextField = (typeof TEXT_FIELDS)[number];

interface FormValues extends Record<TextField, string> {
  nameUz: string;
  nameRu: string;
  slug: string;
  parent: number;
  icon: IconValue;
  isVisible: boolean;
  showOnHome: boolean;
}

/** API maydoni → forma maydoni */
const FIELD_OF: Record<string, string> = { parentId: 'parent', iconId: 'icon' };
const FORM_FIELDS = new Set<string>([
  'nameUz',
  'nameRu',
  'slug',
  'parent',
  'icon',
  'isVisible',
  'showOnHome',
  ...TEXT_FIELDS,
]);
const formField = (field: string) => FIELD_OF[field] ?? field;

const max = (limit: number) => ({ max: limit, message: `Koʻpi bilan ${limit} belgi` });
const orNull = (value: string | undefined) => value?.trim() || null;
/** API → forma (`null` — bo'sh satr) */
const textsOf = (node: AdminCategory | null) =>
  Object.fromEntries(TEXT_FIELDS.map((field) => [field, node?.[field] ?? ''])) as Record<TextField, string>;
/** Forma → API (yangi kategoriyada hammasi yuboriladi, bo'sh — `null`) */
const textsInput = (values: FormValues) =>
  Object.fromEntries(TEXT_FIELDS.map((field) => [field, orNull(values[field])])) as Record<TextField, string | null>;

/** Tahrirlanayotgan kategoriya `?id=` yoki `?new=` da — boshqasiga o'tish ham «saqlanmagan o'zgarish» so'raydi */
export const selectionChanged: BlockerFunction = ({ currentLocation, nextLocation }) => {
  if (currentLocation.pathname !== nextLocation.pathname) return true;
  const key = (search: string) => {
    const params = new URLSearchParams(search);
    return `${params.get('id')}|${params.get('new')}`;
  };
  return key(currentLocation.search) !== key(nextLocation.search);
};

function valuesOf(node: AdminCategory | null, parentId: number | null): FormValues {
  return {
    nameUz: node?.nameUz ?? '',
    nameRu: node?.nameRu ?? '',
    slug: node?.slug ?? '',
    parent: (node ? node.parentId : parentId) ?? ROOT,
    icon: node?.icon ?? null,
    isVisible: node?.isVisible ?? true,
    showOnHome: node?.showOnHome ?? true,
    ...textsOf(node),
  };
}

/** Faqat o'zgargan maydonlar (PATCH) */
function changesOf(values: FormValues, base: FormValues): Partial<CategoryInput> {
  const changes: Partial<CategoryInput> = {};
  if (values.nameUz.trim() !== base.nameUz.trim()) changes.nameUz = values.nameUz.trim();
  const ru = values.nameRu.trim() || null;
  if (ru !== (base.nameRu.trim() || null)) changes.nameRu = ru;
  if (values.slug !== base.slug) changes.slug = values.slug;
  if (values.parent !== base.parent) changes.parentId = values.parent === ROOT ? null : values.parent;
  if ((values.icon?.id ?? null) !== (base.icon?.id ?? null)) changes.iconId = values.icon?.id ?? null;
  if (values.isVisible !== base.isVisible) changes.isVisible = values.isVisible;
  if (values.showOnHome !== base.showOnHome) changes.showOnHome = values.showOnHome;
  for (const field of TEXT_FIELDS) {
    const value = orNull(values[field]);
    if (value !== orNull(base[field])) changes[field] = value;
  }
  return changes;
}

export interface OpenOptions {
  /** Ochilgan panelga fokus (bosilgan tugma panel bilan birga yo'qoladi) */
  focus?: boolean;
  /** Faqat manzil hali shu bo'lsa (so'rov javobi kutilganda foydalanuvchi boshqa joyga o'tmagan) */
  ifStill?: string;
}

interface CategoryEditorProps {
  tree: AdminCategory[];
  /** `null` — yangi kategoriya */
  node: AdminCategory | null;
  /** Yangi kategoriya qaysi ota ichida (`null` — asosiy) */
  createParentId: number | null;
  /** Ro'yxatni serverdan qayta o'qish (saqlangach — sonlar, tartib) */
  reload(): Promise<void>;
  /** Boshqa kategoriyani ochish (`null` — hech biri); yangi ichki kategoriya — `{ newIn }` */
  open(target: number | null | { newIn: number | null }, options?: OpenOptions): void;
  /** Yangi kategoriya formasini yopish */
  onCancel(): void;
  /** Telefonda: panelni yopish tugmasi */
  onClose?: () => void;
  /** Saqlanmagan o'zgarish bor-yo'qligi (sahifa shu paytda ko'rinishni almashtirmaydi) */
  onDirtyChange?: (dirty: boolean) => void;
  /** Ochilganda fokus sarlavhaga (yangi kategoriyada doim «Nomi (UZ)» ga) */
  focusOnMount?: boolean;
  /** Shu panel ochilgan manzil (`?id=6`, `?new=root`) — javobdan keyin foydalanuvchi hali shu yerdami */
  selectionKey: string;
  titleId: string;
}

/**
 * Tahrirlash paneli (maket: AdminCategories, o'ngda; telefonda — pastdan ochiladigan oyna): uz/ru nom, ota,
 * havola (nomdan o'zi, band bo'lsa — maydonda xabar), rasm yoki ikonka, saytda ko'rinishi, qidiruv so'zlari va
 * Google matnlari; o'chirish.
 */
export function CategoryEditor({
  tree,
  node,
  createParentId,
  reload,
  open,
  onCancel,
  onClose,
  onDirtyChange,
  focusOnMount = false,
  selectionKey,
  titleId,
}: CategoryEditorProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm<FormValues>();
  const scrollToField = useScrollToField(form);
  const creating = node === null;
  const [base, setBase] = useState(() => valuesOf(node, createParentId));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  // Yangi kategoriyada havola nomdan yoziladi, foydalanuvchi o'zi o'zgartirmaguncha
  const slugEdited = useRef(false);
  const { remove, dialog } = useDeleteCategory(tree);
  const { confirmHide, dialog: hideDialog } = useHideCategory();
  // Panel qayta yaratiladi (tugma bilan birga) — fokus yo'qolmasin: yangisida nomga, qolganida sarlavhaga
  const titleRef = useRef<HTMLHeadingElement>(null);
  const focusTitle = useRef(focusOnMount);
  useEffect(() => {
    if (creating) (form.getFieldInstance('nameUz') as InputRef | null)?.focus({ preventScroll: true });
    else if (focusTitle.current) titleRef.current?.focus({ preventScroll: true });
  }, [creating, form]);

  const values = Form.useWatch([], form) as FormValues | undefined;
  const dirty = values !== undefined && Object.keys(changesOf({ ...base, ...values }, base)).length > 0;
  const { allowLeave } = useUnsavedChangesGuard(dirty, { shouldBlock: selectionChanged });
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  // Ro'yxat yangilansa (sudrab boshqa otaga, boshqa oynada saqlangan): o'zgartirilmagan forma yangi qiymatlarni oladi
  const freshKey = JSON.stringify(valuesOf(node, createParentId));
  const [syncedKey, setSyncedKey] = useState(freshKey);
  if (syncedKey !== freshKey && !creating && !dirty) {
    setSyncedKey(freshKey);
    setBase(JSON.parse(freshKey) as FormValues);
  }
  useEffect(() => {
    form.setFieldsValue(base);
  }, [form, base]);

  const parent = values?.parent ?? base.parent;
  const hasChildren = (node?.children.length ?? 0) > 0;
  const rootOptions = [
    { value: ROOT, label: '— Asosiy kategoriya —' },
    ...tree.filter((root) => root.id !== node?.id).map((root) => ({ value: root.id, label: root.nameUz })),
  ];
  // Tanlangan ota daraxt o'zgargach (boshqasining ichiga sudraldi, o'chirildi) asosiy emas — maydonda aytiladi
  const parentName = (id: number) => flatten(tree).find((item) => item.id === id)?.nameUz;
  const parentProblem = (id: number) => {
    if (rootOptions.some((option) => option.value === id)) return null;
    const name = parentName(id);
    return name
      ? `«${name}» endi asosiy kategoriya emas — boshqa otani tanlang`
      : 'Bu kategoriya oʻchirilgan — boshqa otani tanlang';
  };
  const parentInvalid = parentProblem(parent) !== null;
  const parentOptions = parentInvalid
    ? [...rootOptions, { value: parent, label: parentName(parent) ?? 'Oʻchirilgan kategoriya' }]
    : rootOptions;
  useEffect(() => {
    if (parentInvalid) void form.validateFields(['parent']).catch(() => undefined);
  }, [form, parentInvalid]);

  const onValuesChange = (changed: Partial<FormValues>) => {
    if (!creating) return;
    if ('slug' in changed) slugEdited.current = Boolean(changed.slug);
    if ('nameUz' in changed && !slugEdited.current) {
      const slug = slugify(changed.nameUz ?? '');
      form.setFieldValue('slug', slug);
      if (slug) void form.validateFields(['slug']).catch(() => undefined);
    }
  };

  const showApiError = (error: unknown) => {
    if (error instanceof ApiError && error.fields.length > 0) {
      const known = error.fields.filter(({ field }) => FORM_FIELDS.has(formField(field)));
      if (known.length > 0) {
        const name = (field: string) => apiFieldName(formField(field)) as [keyof FormValues];
        form.setFields(known.map(({ field, message: text }) => ({ name: name(field), errors: [text] })));
        scrollToField(name(known[0]!.field));
        return;
      }
    }
    if (error instanceof ApiError && error.status === 404) {
      message.error('Kategoriya topilmadi — boshqa oynada oʻchirilgan boʻlishi mumkin. Roʻyxat yangilandi');
      void reload();
      return;
    }
    message.error(errorMessage(error));
  };

  const submit = async (input: FormValues) => {
    const current = { ...base, ...input };
    // Javob kutilganda boshqa kategoriyaga/bo'limga o'tilsa — javobdan keyin qaytarilmaydi. Panel faqat qayta yaratilgan
    // bo'lsa (oyna kengligi o'zgarib, o'ngdagi panel ↔ oyna), manzil o'sha — yaratilgan kategoriya ochiladi
    const from = selectionKey;
    // Saytdan yashirilsa (o'zi yoki yashirin otaga ko'chirilib) — unga olib boradigan bannerlar saytda chiqmaydi:
    // o'chirishdagi kabi avval qaysilari ekani ko'rsatiladi va tasdiq so'raladi (a3-rv-R2)
    const leaving = creating
      ? []
      : bannersLeavingSite(tree, node, {
          isVisible: current.isVisible,
          parentId: current.parent === ROOT ? null : current.parent,
        });
    if (!creating && !(await confirmHide(node, leaving))) return;
    setSaving(true);
    try {
      if (creating) {
        const created = await createCategory({
          nameUz: current.nameUz.trim(),
          nameRu: current.nameRu.trim() || null,
          slug: current.slug,
          parentId: current.parent === ROOT ? null : current.parent,
          iconId: current.icon?.id ?? null,
          isVisible: current.isVisible,
          showOnHome: current.showOnHome,
          ...textsInput(current),
        });
        setBase(current);
        message.success(`«${created.nameUz}» qoʻshildi`);
        await reload();
        allowLeave();
        open(created.id, { focus: true, ifStill: from });
        return;
      }
      const changes = changesOf(current, base);
      if (Object.keys(changes).length === 0) {
        message.info('Oʻzgarish yoʻq');
        return;
      }
      const saved = await updateCategory(node.id, changes);
      const next = {
        ...current,
        nameUz: saved.nameUz,
        nameRu: saved.nameRu ?? '',
        slug: saved.slug,
        ...textsOf(saved),
      };
      setBase(next);
      form.setFieldsValue(next);
      message.success(
        leaving.length > 0
          ? `Saqlandi. ${leaving.length} ta banner saytda chiqmaydi — kategoriya koʻrsatilsa, qaytadi`
          : 'Saqlandi',
      );
      await reload();
    } catch (error) {
      // Saqlash paytida forma o'chiq (disabled) — xato maydoniga fokus qo'yishdan oldin yoqiladi
      flushSync(() => setSaving(false));
      showApiError(error);
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!node) return;
    const from = selectionKey;
    const outcome = await remove(node);
    if (outcome === 'cancelled') return;
    // Boshqa oynada o'zgargan (ichiga kategoriya qo'shilgan) — ro'yxat yangilanadi, panel joyida qoladi
    await reload();
    if (outcome !== 'deleted') return;
    allowLeave();
    open(node.parentId, { focus: true, ifStill: from });
  };

  const shownCount = node ? `${node.productCount} ta mahsulot · ${node.publishedCount} tasi saytda` : null;

  return (
    <div className="adm-cat-editor">
      <div className="adm-cat-editor__head">
        <span className="adm-cat-overline">{creating ? 'Yangi kategoriya' : 'Tahrirlash'}</span>
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="adm-cat-editor__title">
          {creating ? (parent === ROOT ? 'Asosiy kategoriya' : `«${parentName(parent) ?? ''}» ichida`) : node.nameUz}
        </h2>
        {shownCount ? <span className="adm-cat-editor__count">{shownCount}</span> : null}
        {onClose ? (
          <Button
            type="text"
            className="adm-cat-editor__close"
            icon={<CloseIcon size={20} />}
            aria-label="Yopish"
            onClick={onClose}
          />
        ) : null}
      </div>

      <Form<FormValues>
        form={form}
        name={creating ? 'category-new' : `category-${node.id}`}
        layout="vertical"
        requiredMark={false}
        initialValues={base}
        onValuesChange={onValuesChange}
        onFinish={submit}
        disabled={saving}
        className="adm-cat-form"
      >
        <div className="adm-cat-form__names">
          <Form.Item
            name="nameUz"
            label="Nomi (UZ)"
            rules={[
              { required: true, whitespace: true, message: 'Nomini kiriting' },
              { max: CATEGORY_NAME_MAX, message: `Koʻpi bilan ${CATEGORY_NAME_MAX} belgi` },
            ]}
          >
            <Input autoComplete="off" maxLength={CATEGORY_NAME_MAX + 20} />
          </Form.Item>
          <Form.Item
            name="nameRu"
            label="Nomi (RU)"
            rules={[{ max: CATEGORY_NAME_MAX, message: `Koʻpi bilan ${CATEGORY_NAME_MAX} belgi` }]}
            extra="Boʻsh boʻlsa, rus saytida oʻzbekcha nomi chiqadi"
          >
            <Input autoComplete="off" lang="ru" maxLength={CATEGORY_NAME_MAX + 20} />
          </Form.Item>
        </div>

        <Form.Item
          name="parent"
          label="Ota kategoriya"
          extra={hasChildren ? 'Ichida kategoriyalar bor — faqat asosiy boʻla oladi (2 daraja)' : undefined}
          rules={[
            {
              validator: (_rule, value: number = ROOT) => {
                const problem = parentProblem(value);
                return problem ? Promise.reject(new Error(problem)) : Promise.resolve();
              },
            },
          ]}
        >
          <Select options={parentOptions} disabled={hasChildren} />
        </Form.Item>

        <Form.Item
          label="Havola (URL)"
          htmlFor={`${creating ? 'category-new' : `category-${node.id}`}_slug`}
          extra={
            creating
              ? 'Nomdan oʻzi yoziladi, oʻzgartirish mumkin'
              : values && values.slug !== base.slug
                ? 'Eski havola saytda yangisiga yoʻnaltiriladi'
                : undefined
          }
          required
        >
          <Space.Compact block>
            <Space.Addon>/catalog/</Space.Addon>
            <Form.Item
              name="slug"
              noStyle
              normalize={normalizeSlugInput}
              rules={[
                {
                  validator: (_rule, value: string = '') => {
                    const problem = slugProblem(value);
                    if (problem) return Promise.reject(new Error(problem));
                    const owner = slugOwner(tree, value, node?.id ?? null);
                    if (owner) {
                      const old = owner.slug !== value;
                      return Promise.reject(
                        new Error(`Bu havola band: «${owner.nameUz}» kategoriyasi${old ? 'ning eski havolasi' : 'da'}`),
                      );
                    }
                    return Promise.resolve();
                  },
                },
              ]}
            >
              <Input autoComplete="off" spellCheck={false} inputMode="url" />
            </Form.Item>
          </Space.Compact>
        </Form.Item>

        <Form.Item name="icon" label="Rasm yoki ikonka">
          <IconField name={values?.nameUz || base.nameUz} onUploadingChange={setUploading} />
        </Form.Item>

        <label className="adm-cat-toggle">
          <span>Saytda koʻrsatish</span>
          <Form.Item name="isVisible" valuePropName="checked" noStyle>
            <input type="checkbox" disabled={saving} />
          </Form.Item>
        </label>
        <label className="adm-cat-toggle" hidden={parent !== ROOT}>
          <span>Bosh sahifadagi kategoriyalar qatorida</span>
          <Form.Item name="showOnHome" valuePropName="checked" noStyle>
            <input type="checkbox" disabled={saving} />
          </Form.Item>
        </label>

        <h3 className="adm-cat-form__subhead">Qidiruv va Google</h3>
        <Form.Item
          name="searchKeywords"
          label="Qidiruv soʻzlari"
          extra="Vergul bilan. Shu soʻzlar bilan qidirilganda kategoriyaning hamma mahsulotlari chiqadi. Saytda koʻrinmaydi."
          rules={[max(CATEGORY_KEYWORDS_MAX)]}
        >
          <Input.TextArea
            autoSize={{ minRows: 2, maxRows: 5 }}
            maxLength={CATEGORY_KEYWORDS_MAX}
            placeholder="Masalan: духи, aromat, hid, parfyum"
          />
        </Form.Item>
        <Form.Item
          name="seoTitleUz"
          label="SEO sarlavha (UZ)"
          extra="Boʻsh boʻlsa — kategoriya nomi. Oxiriga « — Tarvuz market» qoʻshiladi"
          rules={[max(CATEGORY_SEO_TITLE_MAX)]}
        >
          <Input autoComplete="off" maxLength={CATEGORY_SEO_TITLE_MAX} />
        </Form.Item>
        <Form.Item
          name="seoTitleRu"
          label="SEO sarlavha (RU)"
          extra="Boʻsh boʻlsa — oʻzbekchasi, u ham boʻsh boʻlsa — kategoriya nomi. Oxiriga « — Tarvuz market» qoʻshiladi"
          rules={[max(CATEGORY_SEO_TITLE_MAX)]}
        >
          <Input autoComplete="off" lang="ru" maxLength={CATEGORY_SEO_TITLE_MAX} />
        </Form.Item>
        <Form.Item
          name="seoDescriptionUz"
          label="SEO tavsif (UZ)"
          extra="Googleʼda sarlavha ostida chiqadi. Boʻsh boʻlsa — umumiy matn"
          rules={[max(CATEGORY_SEO_DESCRIPTION_MAX)]}
        >
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} maxLength={CATEGORY_SEO_DESCRIPTION_MAX} />
        </Form.Item>
        <Form.Item
          name="seoDescriptionRu"
          label="SEO tavsif (RU)"
          extra="Googleʼda sarlavha ostida chiqadi. Boʻsh boʻlsa — oʻzbekchasi, u ham boʻsh boʻlsa — umumiy matn"
          rules={[max(CATEGORY_SEO_DESCRIPTION_MAX)]}
        >
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} lang="ru" maxLength={CATEGORY_SEO_DESCRIPTION_MAX} />
        </Form.Item>

        <div className="adm-cat-actions">
          <Button type="primary" htmlType="submit" loading={saving} disabled={uploading} block>
            {creating ? 'Qoʻshish' : 'Saqlash'}
          </Button>
          {creating ? (
            <Button onClick={onCancel} disabled={saving}>
              Bekor qilish
            </Button>
          ) : (
            <Button
              className="adm-cat-delete"
              danger
              icon={<TrashIcon size={18} />}
              aria-label="Kategoriyani oʻchirish"
              title="Kategoriyani oʻchirish"
              onClick={onDelete}
              disabled={saving}
            />
          )}
        </div>
      </Form>

      {!creating && node.parentId === null ? (
        <Button type="link" className="adm-cat-add-child" icon={<PlusIcon />} onClick={() => open({ newIn: node.id })}>
          Ichki kategoriya qoʻshish
        </Button>
      ) : null}
      {!creating ? (
        <p className="adm-cat-note">
          Mahsulotlari bor kategoriyani oʻchirishdan oldin ularni boshqa kategoriyaga koʻchirish soʻraladi.
        </p>
      ) : null}
      {dialog}
      {hideDialog}
    </div>
  );
}
