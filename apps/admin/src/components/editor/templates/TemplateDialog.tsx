import { Alert, App, Button, Form, Input, Modal, Segmented, Spin, Switch } from 'antd';
import { useEffect, useId, useRef, useState } from 'react';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import { docHasContent, LANG_LABEL, type EditorDoc, type EditorLang } from '../doc';
import { TEMPLATE_NAME_TAKEN, templatesApi, type Template } from '../editor-api';
import { RichEditorImpl } from '../RichEditorImpl';
import { templatesStore } from './store';

export interface TemplateDraft {
  contentUz?: EditorDoc | null;
  contentRu?: EditorDoc | null;
}

interface TemplateDialogProps {
  /** Tahrirlanadigan shablon; null — yangi */
  templateId: number | null;
  /** Yangi shablon uchun boshlang'ich matn (muharrirdagi tanlangan qism) */
  draft?: TemplateDraft;
  /** Umumiy blok yaratish mumkinmi (mahsulot tavsifida) */
  allowShared: boolean;
  onClose(): void;
}

/**
 * Shablon yaratish/tahrirlash (TC8): nomi, o'zbekcha va ruscha matni. Umumiy blok tahrirlansa — API u turgan hamma
 * mahsulotni shu so'rovda yangilaydi, javobdagi son adminga aytiladi.
 */
export function TemplateDialog({ templateId, draft, allowShared, onClose }: TemplateDialogProps) {
  const { message } = App.useApp();
  const formId = useId();
  const [template, setTemplate] = useState<Template | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [isShared, setIsShared] = useState(false);
  const [contentUz, setContentUz] = useState<EditorDoc | null>(draft?.contentUz ?? null);
  const [contentRu, setContentRu] = useState<EditorDoc | null>(draft?.contentRu ?? null);
  const [lang, setLang] = useState<EditorLang>(draft?.contentRu && !draft.contentUz ? 'ru' : 'uz');
  const [errors, setErrors] = useState<{ name?: string; content?: string }>({});
  const [saving, setSaving] = useState(false);
  // Oyna hali ochiqmi: saqlash davomida «Bekor qilish» yoki Esc bosilsa, javob kelganda `onClose` qayta chaqirilmaydi
  // (aks holda muharrir fokusni qaytarishni qayta yoqib, boshqa maydonda yozayotgan adminni muharrirga tortardi)
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (templateId === null) return;
    const controller = new AbortController();
    templatesApi
      .get(templateId, controller.signal)
      .then((loaded) => {
        setTemplate(loaded);
        setName(loaded.name);
        setIsShared(loaded.isShared);
        setContentUz(loaded.contentUz);
        setContentRu(loaded.contentRu);
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [templateId]);

  const loading = templateId !== null && !template && !loadError;

  const save = async () => {
    const nextErrors: typeof errors = {};
    if (!name.trim()) nextErrors.name = 'Shablon nomini kiriting';
    if (!docHasContent(contentUz)) nextErrors.content = 'Oʻzbekcha matn boʻsh';
    setErrors(nextErrors);
    if (nextErrors.name || nextErrors.content) {
      if (nextErrors.content) setLang('uz');
      return;
    }
    setSaving(true);
    try {
      const body = { name: name.trim(), contentUz: contentUz!, contentRu: docHasContent(contentRu) ? contentRu : null };
      const saved = template
        ? await templatesApi.update(template.id, body)
        : await templatesApi.create({ ...body, isShared });
      templatesStore.emit({ type: 'saved', template: saved });
      message.success(
        saved.isShared && saved.updatedProducts
          ? `Shablon saqlandi. ${saved.updatedProducts} ta mahsulotda yangilandi`
          : 'Shablon saqlandi',
      );
      if (mounted.current) onClose();
    } catch (error) {
      if (error instanceof ApiError && (error.code === TEMPLATE_NAME_TAKEN || error.fieldError('name'))) {
        setErrors({ name: error.message });
      } else if (error instanceof ApiError && error.fields.some((field) => field.field.startsWith('content'))) {
        setErrors({ content: error.fields.find((field) => field.field.startsWith('content'))?.message });
      } else {
        message.error(errorMessage(error));
      }
    } finally {
      setSaving(false);
    }
  };

  const usage = template?.isShared ? (template.usageCount ?? 0) : 0;

  return (
    <Modal
      open
      title={template ? `Shablon: ${template.name}` : 'Yangi shablon'}
      onCancel={onClose}
      width={860}
      destroyOnHidden
      mask={{ closable: false }}
      className="adm-re-template-dialog"
      footer={
        <div className="adm-re-dialog__footer">
          <span className="adm-re-dialog__spacer" />
          <Button onClick={onClose}>Bekor qilish</Button>
          <Button type="primary" htmlType="submit" form={formId} loading={saving} disabled={loading || !!loadError}>
            {usage > 0 ? `Saqlash va ${usage} ta mahsulotda yangilash` : 'Saqlash'}
          </Button>
        </div>
      }
    >
      {loadError ? (
        <Alert type="error" showIcon title={loadError} />
      ) : loading ? (
        <div className="adm-re-center">
          <Spin />
        </div>
      ) : (
        <Form component="div" layout="vertical" className="adm-re-dialog">
          <form
            id={formId}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void save();
            }}
          >
            <Form.Item
              label="Nomi"
              htmlFor={`${formId}-name`}
              validateStatus={errors.name ? 'error' : undefined}
              help={errors.name}
            >
              <Input
                id={`${formId}-name`}
                // oxlint-disable-next-line jsx-a11y/no-autofocus -- oyna shu maydonni toʻldirish uchun ochiladi
                autoFocus
                value={name}
                maxLength={100}
                placeholder="Masalan: Toʻlov va yetkazish"
                onChange={(event) => {
                  setName(event.target.value);
                  setErrors((current) => ({ ...current, name: undefined }));
                }}
              />
            </Form.Item>
            {template ? (
              template.isShared && (
                <Alert
                  className="adm-re-template-dialog__note"
                  type={usage ? 'warning' : 'info'}
                  showIcon
                  title={
                    usage
                      ? `Umumiy blok ${usage} ta mahsulotda turibdi — saqlasangiz, hammasida shu matn chiqadi`
                      : 'Umumiy blok hali hech bir mahsulotda yoʻq'
                  }
                />
              )
            ) : allowShared ? (
              <Form.Item
                label="Umumiy blok"
                help="Mahsulotlarga «bir butun» boʻlib qoʻyiladi: shablon tahrirlansa — hamma mahsulotda yangilanadi. Keyin oʻzgartirib boʻlmaydi"
              >
                <Switch checked={isShared} onChange={setIsShared} aria-label="Umumiy blok" />
              </Form.Item>
            ) : null}
            <div className="adm-re-template-dialog__lang">
              <Segmented
                value={lang}
                onChange={(value) => setLang(value as EditorLang)}
                options={(['uz', 'ru'] as const).map((value) => ({ value, label: LANG_LABEL[value] }))}
              />
              {errors.content && <span className="adm-re-error">{errors.content}</span>}
            </div>
            {/* Ikkala til ham ochiq turadi: har birining «bekor qilish» tarixi saqlanadi */}
            <div hidden={lang !== 'uz'}>
              <RichEditorImpl
                label="Shablon matni, oʻzbekcha"
                lang="uz"
                value={contentUz}
                onChange={(next) => {
                  setContentUz(next);
                  setErrors((current) => ({ ...current, content: undefined }));
                }}
                copyFrom={{ lang: 'ru', get: () => contentRu }}
                rows={6}
                allowTemplates={false}
              />
            </div>
            <div hidden={lang !== 'ru'}>
              <RichEditorImpl
                label="Shablon matni, ruscha"
                lang="ru"
                value={contentRu}
                onChange={setContentRu}
                copyFrom={{ lang: 'uz', get: () => contentUz }}
                placeholder="Boʻsh boʻlsa — ruscha sahifada oʻzbekchasi chiqadi"
                rows={6}
                allowTemplates={false}
              />
            </div>
          </form>
        </Form>
      )}
    </Modal>
  );
}
