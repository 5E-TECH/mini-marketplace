import { Alert, App, Button, Form, Input, Segmented, Skeleton, Switch } from 'antd';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BANNER_LIMITS,
  fetchAnnouncement,
  saveAnnouncement,
  type Announcement,
  type AnnouncementInput,
} from '@/api/banners';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import { useScrollToField } from '@/hooks/useScrollToField';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { linkProblem } from './link';

interface AnnouncementValues {
  enabled: boolean;
  textUz: string;
  textRu: string;
  path: string;
}

const toValues = (announcement: Announcement): AnnouncementValues => ({
  enabled: announcement.enabled,
  textUz: announcement.textUz ?? '',
  textRu: announcement.textRu ?? '',
  path: announcement.path ?? '',
});

const clean = (value: string) => value.trim() || null;

/** Saqlanadigan ko'rinish (solishtirish va PATCH uchun) */
function toComparable(values: AnnouncementValues) {
  return {
    enabled: values.enabled,
    textUz: clean(values.textUz),
    textRu: clean(values.textRu),
    path: clean(values.path),
  };
}

/**
 * PATCH tanasi — faqat o'zgarganlari. API o'zbekcha matnni bo'shatishga ruxsat bermaydi (`textUz` majburiy satr):
 * o'chirilgan satrda matn bo'shatilsa, eski matn bazada qoladi, saytda baribir chiqmaydi.
 */
function patchOf(next: AnnouncementValues, before: AnnouncementValues): AnnouncementInput {
  const a = toComparable(next);
  const b = toComparable(before);
  const patch: AnnouncementInput = {};
  if (a.enabled !== b.enabled) patch.enabled = a.enabled;
  if (a.textUz !== b.textUz && a.textUz) patch.textUz = a.textUz;
  if (a.textRu !== b.textRu) patch.textRu = a.textRu;
  if (a.path !== b.path) patch.path = a.path;
  return patch;
}

/**
 * Sarlavha ustidagi yuqori e'lon satri (`/admin/settings/announcement`): yoqish/o'chirish, uz/ru matn, havola.
 * O'chirilsa saytda satr joyi yopiladi (sarlavha tepadan boshlanadi). Ostida — saytdagidek ko'rinishi.
 */
export function AnnouncementCard() {
  const { message } = App.useApp();
  const [form] = Form.useForm<AnnouncementValues>();
  const scrollToField = useScrollToField(form);
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [initial, setInitial] = useState<AnnouncementValues | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lang, setLang] = useState<'uz' | 'ru'>('uz');
  const values = Form.useWatch((all: AnnouncementValues) => all, { form, preserve: true }) as
    AnnouncementValues | undefined;
  // Forma hali ulanmagan bo'lsa `useWatch` bo'sh obyekt beradi — boshlang'ich qiymatlar ustiga qo'yiladi
  const current = useMemo(() => (initial ? { ...initial, ...values } : null), [initial, values]);
  const dirty = Boolean(
    initial && current && JSON.stringify(toComparable(current)) !== JSON.stringify(toComparable(initial)),
  );
  useUnsavedChangesGuard(dirty);

  const fetchInitial = useCallback(
    (signal?: AbortSignal) =>
      fetchAnnouncement(signal).then(
        (announcement) => setInitial(toValues(announcement)),
        (error: unknown) => {
          if (!isAbortError(error)) setLoadError(errorMessage(error));
        },
      ),
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchInitial(controller.signal);
    return () => controller.abort();
  }, [fetchInitial]);

  const retry = () => {
    setLoadError(null);
    void fetchInitial();
  };

  useEffect(() => {
    if (initial) form.setFieldsValue(initial);
  }, [form, initial]);

  const save = async (next: AnnouncementValues) => {
    if (!initial) return;
    const patch = patchOf(next, initial);
    if (!Object.keys(patch).length) {
      // Faqat bo'shatilgan o'zbekcha matn (o'chirilgan satrda) — bazada eski matn qoladi
      setInitial({ ...next });
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const saved = await saveAnnouncement(patch);
      const savedValues = toValues(saved);
      // O'chirilgan satrda bo'shatilgan matn formada bo'sh qoladi (saytda baribir chiqmaydi)
      if (!next.textUz.trim()) savedValues.textUz = '';
      setInitial(savedValues);
      form.setFieldsValue(savedValues);
      message.success(
        saved.enabled
          ? 'Eʼlon satri saqlandi. Saytda 1 daqiqa ichida koʻrinadi'
          : patch.enabled === false
            ? 'Eʼlon satri oʻchirildi. Saytda 1 daqiqa ichida yopiladi'
            : 'Eʼlon satri saqlandi. U oʻchirilgan — saytda koʻrinmaydi',
      );
    } catch (error) {
      if (error instanceof ApiError && error.fields.length) {
        const names: (keyof AnnouncementValues)[] = ['enabled', 'textUz', 'textRu', 'path'];
        const known = error.fields.filter(({ field }) => names.includes(field as keyof AnnouncementValues));
        form.setFields(
          known.map(({ field, message: text }) => ({ name: field as keyof AnnouncementValues, errors: [text] })),
        );
        if (known[0]) scrollToField(known[0].field);
        else setFormError(error.message);
      } else {
        setFormError(errorMessage(error));
      }
    } finally {
      setSaving(false);
    }
  };

  const text = current ? (lang === 'ru' ? current.textRu.trim() || current.textUz.trim() : current.textUz.trim()) : '';
  const ruFallback = Boolean(current?.textUz.trim()) && !current?.textRu.trim();

  return (
    <section className="adm-card adm-bnr-card" aria-labelledby={headingId}>
      <div className="adm-bnr-card__head">
        <h2 id={headingId} className="adm-card-title" ref={headingRef} tabIndex={-1}>
          Yuqori eʼlon satri
        </h2>
      </div>
      {loadError ? (
        <Alert
          type="error"
          showIcon
          title={`Eʼlon satri yuklanmadi: ${loadError}`}
          action={
            <Button size="small" onClick={retry}>
              Qayta urinish
            </Button>
          }
        />
      ) : !initial || !current ? (
        <Skeleton active paragraph={{ rows: 2 }} title={false} />
      ) : (
        <Form<AnnouncementValues>
          form={form}
          layout="vertical"
          initialValues={initial}
          onFinish={(next) => void save(next)}
          disabled={saving}
          requiredMark="optional"
          className="adm-bnr-form"
        >
          <div className="adm-bnr-switch-row">
            <Form.Item name="enabled" valuePropName="checked" noStyle>
              <Switch id="announcement-enabled" />
            </Form.Item>
            <label htmlFor="announcement-enabled">Saytda yoqilgan</label>
          </div>
          <Form.Item
            name="textUz"
            label="Eʼlon matni (UZ)"
            dependencies={['enabled']}
            required={current.enabled}
            rules={[
              ({ getFieldValue }) => ({
                validator: (_, value: string) => {
                  const trimmed = (value ?? '').trim();
                  if (getFieldValue('enabled') && !trimmed) return Promise.reject(new Error('Eʼlon matnini kiriting'));
                  if (trimmed.length > BANNER_LIMITS.announcement) {
                    return Promise.reject(new Error(`Koʻpi bilan ${BANNER_LIMITS.announcement} belgi`));
                  }
                  return Promise.resolve();
                },
              }),
            ]}
          >
            <Input maxLength={BANNER_LIMITS.announcement + 20} autoComplete="off" />
          </Form.Item>
          <Form.Item
            name="textRu"
            label="Eʼlon matni (RU)"
            rules={[{ max: BANNER_LIMITS.announcement, message: `Koʻpi bilan ${BANNER_LIMITS.announcement} belgi` }]}
          >
            <Input maxLength={BANNER_LIMITS.announcement + 20} autoComplete="off" lang="ru" />
          </Form.Item>
          {ruFallback ? (
            <Alert
              type="warning"
              role="status"
              showIcon
              className="adm-bnr-alert"
              title="Ruscha matn yoʻq — rus tilidagi saytda oʻzbekchasi chiqadi"
            />
          ) : null}
          <Form.Item
            name="path"
            label="Havola"
            extra="Ixtiyoriy: bosilganda qayerga — /promotions yoki https://…"
            rules={[
              {
                validator: (_, value: string) =>
                  linkProblem(value) ? Promise.reject(new Error(linkProblem(value)!)) : Promise.resolve(),
              },
            ]}
          >
            <Input inputMode="url" autoComplete="off" spellCheck={false} placeholder="/promotions" />
          </Form.Item>

          <div className="adm-bnr-preview-block">
            <div className="adm-bnr-preview-block__head">
              <span className="adm-bnr-label">Saytda koʻrinishi</span>
              <Segmented
                size="small"
                value={lang}
                onChange={(value) => setLang(value as 'uz' | 'ru')}
                options={[
                  { value: 'uz', label: 'UZ' },
                  { value: 'ru', label: 'RU' },
                ]}
                aria-label="Eʼlon koʻrinishi tili"
              />
            </div>
            {current.enabled && current.textUz.trim() ? (
              <div
                className="adm-bnr-announcement"
                role="img"
                aria-label={`Eʼlon satri (${lang.toUpperCase()}): ${text}`}
              >
                {text}
              </div>
            ) : (
              <p className="adm-bnr-announcement adm-bnr-announcement--off">
                Eʼlon satri oʻchirilgan — saytda joyi yopiladi, sarlavha tepadan boshlanadi
              </p>
            )}
          </div>

          {formError ? <Alert type="error" showIcon role="alert" className="adm-bnr-alert" title={formError} /> : null}
          <div className="adm-bnr-actions">
            <Button type="primary" htmlType="submit" loading={saving} disabled={!dirty}>
              Saqlash
            </Button>
            {dirty ? (
              <Button
                onClick={() => {
                  form.setFieldsValue(initial);
                  // Tugma o'zi yo'qoladi — fokus karta sarlavhasiga
                  headingRef.current?.focus();
                }}
                disabled={saving}
              >
                Bekor qilish
              </Button>
            ) : null}
          </div>
        </Form>
      )}
    </section>
  );
}
