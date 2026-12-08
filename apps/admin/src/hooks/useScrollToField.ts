import type { FormInstance, FormProps } from 'antd';
import { useCallback } from 'react';
import { useIsMobile } from './useMediaQuery';

type FieldScrollOptions = Exclude<NonNullable<FormProps['scrollToFirstError']>, boolean>;
type FieldName = Parameters<FormInstance['scrollToField']>[0];

/** O'zi suriladigan oyna (Modal) va pastki/yon panel (Drawer): ichidagi forma faqat shularni suradi */
const OVERLAY_SCROLLERS = '.ant-modal-wrap, .ant-drawer-body';

/**
 * Xato maydonga o'tish (saqlashda — hamma formalar uchun standart, `AppProviders`): maydon ekran o'rtasiga
 * suriladi va fokus oladi. Telefonda doim suriladi: antd «ko'rinib turibdi» deb surmasdi, holbuki maydon tepadagi
 * qator yoki pastki menyu ostida qolgan bo'lishi mumkin. Oyna/panel ichidagi forma orqadagi sahifani siljitmaydi.
 */
export function fieldScrollOptions(mobile: boolean): FieldScrollOptions {
  return {
    block: 'center',
    scrollMode: mobile ? 'always' : 'if-needed',
    focus: true,
    boundary: (parent) => !parent.matches(OVERLAY_SCROLLERS),
  };
}

/**
 * API xato maydoni → antd maydon nomi: `'attributes.0.value'` → `['attributes', 0, 'value']`. API ichma-ich maydonni
 * nuqta bilan yozadi; antd esa nomni qism-qism (indeks — son) solishtiradi, satr holida xato hech qayerda chiqmaydi.
 */
export function apiFieldName(field: string): (string | number)[] {
  return field.split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part));
}

/**
 * Server xatosini `form.setFields` bilan qo'ygandan keyin o'sha maydonga o'tish (saqlashdagi bilan bir xil):
 * `setFields` o'zi surmaydi, `form.scrollToField(name)` esa standart holda maydonni sarlavha ostida qoldiradi.
 * Hook komponent tepasida chaqiriladi, qaytgan funksiya — xato kelganda.
 *
 * @example
 * const scrollToField = useScrollToField(form);
 * // catch (error) { if (error instanceof ApiError && error.fields.length) { … } }
 * form.setFields(error.fields.map(({ field, message }) => ({ name: apiFieldName(field), errors: [message] })));
 * scrollToField(apiFieldName(error.fields[0].field));
 */
export function useScrollToField(form: FormInstance) {
  const mobile = useIsMobile();
  return useCallback((name: FieldName) => form.scrollToField(name, fieldScrollOptions(mobile)), [form, mobile]);
}
