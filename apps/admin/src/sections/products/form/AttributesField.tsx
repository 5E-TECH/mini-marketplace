import { Button, Form, Input } from 'antd';
import { useRef } from 'react';
import { CloseIcon, PlusIcon } from './icons';
import { isEmptyAttribute, LIMITS, type FormAttribute, type Lang } from './values';

/**
 * Xususiyatlar jadvali (maket: «Xususiyatlar» — nomi, qiymati, o'chirish). Tanlangan til ustunlari ko'rinadi,
 * ikkinchi til maydonlari formada qoladi. Butunlay bo'sh qator saqlanmaydi; yarim to'ldirilgani — xato.
 */
export function AttributesField({ lang }: { lang: Lang }) {
  const form = Form.useFormInstance();
  // Ruscha maydonda o'zbekchasi namuna bo'lib turadi (bo'sh qolsa saytda shu chiqadi)
  const rows = (Form.useWatch('attributes', form) as FormAttribute[] | undefined) ?? [];
  const suffix = lang === 'uz' ? 'Uz' : 'Ru';
  const ru = lang === 'ru';
  const boxRef = useRef<HTMLDivElement>(null);

  /** Qator o'chirilgach fokus yo'qolmasin: o'rniga kelgan qatorning nomi, qator qolmasa — «Qator qoʻshish» */
  const focusAfterRemove = (index: number) =>
    window.requestAnimationFrame(() => {
      const row = boxRef.current?.querySelectorAll('.adm-pf-attrs__row')[index];
      const target =
        row?.querySelector<HTMLElement>('.adm-pf-attrs__pair:not([hidden]) input') ??
        boxRef.current?.querySelector<HTMLElement>('.adm-pf-attrs__add');
      target?.focus();
    });

  /** Qatorda biror narsa yozilgan bo'lsa, o'zbekcha nomi va qiymati majburiy (API) */
  const requiredWhenFilled = (index: number, message: string) => ({
    validator: async (_: unknown, value: string | undefined) => {
      const row = form.getFieldValue(['attributes', index]) as FormAttribute | undefined;
      if (isEmptyAttribute(row) || value?.trim()) return;
      throw new Error(message);
    },
  });

  return (
    <Form.List name="attributes">
      {(fields, { add, remove }) => (
        <div className="adm-pf-attrs" ref={boxRef}>
          {fields.length ? (
            <div className="adm-pf-attrs__rows" role="list">
              {fields.map((field) => (
                <div key={field.key} className="adm-pf-attrs__row" role="listitem">
                  {(['Uz', 'Ru'] as const).map((part) => (
                    <div key={part} className="adm-pf-attrs__pair" hidden={part !== suffix}>
                      <Form.Item
                        name={[field.name, `name${part}`]}
                        className="adm-pf-attrs__name"
                        dependencies={[['attributes', field.name, 'valueUz']]}
                        rules={[
                          ...(part === 'Uz' ? [requiredWhenFilled(field.name, 'Xususiyat nomini kiriting')] : []),
                          { max: LIMITS.attributeName, message: `Koʻpi bilan ${LIMITS.attributeName} belgi` },
                        ]}
                      >
                        <Input
                          aria-label={`${field.name + 1}-xususiyat nomi${part === 'Ru' ? ' (ruscha)' : ''}`}
                          placeholder={part === 'Ru' ? rows[field.name]?.nameUz || 'Материал' : 'Material'}
                          maxLength={LIMITS.attributeName}
                          lang={part === 'Ru' ? 'ru' : 'uz'}
                        />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, `value${part}`]}
                        className="adm-pf-attrs__value"
                        dependencies={[['attributes', field.name, 'nameUz']]}
                        rules={[
                          ...(part === 'Uz' ? [requiredWhenFilled(field.name, 'Qiymatini kiriting')] : []),
                          { max: LIMITS.attributeValue, message: `Koʻpi bilan ${LIMITS.attributeValue} belgi` },
                        ]}
                      >
                        <Input
                          aria-label={`${field.name + 1}-xususiyat qiymati${part === 'Ru' ? ' (ruscha)' : ''}`}
                          placeholder={part === 'Ru' ? rows[field.name]?.valueUz || '100% хлопок' : '100% paxta'}
                          maxLength={LIMITS.attributeValue}
                          lang={part === 'Ru' ? 'ru' : 'uz'}
                        />
                      </Form.Item>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="adm-pf-icon-btn"
                    aria-label={`${field.name + 1}-qatorni oʻchirish`}
                    title="Qatorni oʻchirish"
                    onClick={() => {
                      remove(field.name);
                      focusAfterRemove(field.name);
                    }}
                  >
                    <CloseIcon size={18} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="adm-pf-hint adm-pf-attrs__empty">
              Masalan: Material — 100% paxta, Oʻlchamlar — S, M, L. Saytda mahsulot sahifasida jadval boʻlib chiqadi.
            </p>
          )}
          {ru && fields.length ? (
            <p className="adm-pf-hint">Ruscha boʻsh qolsa, rus saytida oʻzbekchasi chiqadi.</p>
          ) : null}
          {fields.length < LIMITS.attributes ? (
            <Button
              className="adm-pf-soft-btn adm-pf-attrs__add"
              icon={<PlusIcon size={16} />}
              onClick={() => add({ nameUz: '', nameRu: '', valueUz: '', valueRu: '' } satisfies FormAttribute)}
            >
              Qator qoʻshish
            </Button>
          ) : null}
        </div>
      )}
    </Form.List>
  );
}
