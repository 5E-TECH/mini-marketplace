import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button, ConfigProvider, Form, Input, theme } from 'antd';
import { use } from 'react';
import { describe, expect, it } from 'vitest';
import { apiFieldName, fieldScrollOptions, useScrollToField } from '@/hooks/useScrollToField';
import { setCoarsePointer, setReducedMotion, setViewportWidth } from '@/test/viewport';
import { AppProviders } from './AppProviders';

/** Ant Design'ning amaldagi tokenlarini sahifaga chiqaradi */
function TokenProbe() {
  const { token } = theme.useToken();
  return (
    <output data-testid="token">{JSON.stringify({ controlHeight: token.controlHeight, motion: token.motion })}</output>
  );
}

function renderTokens() {
  render(
    <AppProviders>
      <TokenProbe />
    </AppProviders>,
  );
  return JSON.parse(screen.getByTestId('token').textContent ?? '{}') as { controlHeight: number; motion: boolean };
}

describe('AppProviders — ekranga qarab mavzu', () => {
  it('kompyuterda (sichqoncha) boshqaruv elementlari 40 px, animatsiyalar yoqilgan', () => {
    expect(renderTokens()).toEqual({ controlHeight: 40, motion: true });
  });

  it('telefonda 44 px', () => {
    setViewportWidth(390);
    expect(renderTokens().controlHeight).toBe(44);
  });

  it('keng sensorli ekranda (planshet, 1440 px) ham 44 px', () => {
    setCoarsePointer(true);
    expect(renderTokens().controlHeight).toBe(44);
  });

  it('prefers-reduced-motion — Ant Design animatsiyalari o‘chadi', () => {
    setReducedMotion(true);
    expect(renderTokens().motion).toBe(false);
  });

  it('formalar standarti: xato maydonga o‘tish, telefonda maydon doim o‘rtaga suriladi', () => {
    const config = (): unknown => {
      let value: unknown;
      function Probe() {
        value = use(ConfigProvider.ConfigContext).form?.scrollToFirstError;
        return null;
      }
      const { unmount } = render(
        <AppProviders>
          <Probe />
        </AppProviders>,
      );
      unmount();
      return value;
    };
    const scrollTo = { block: 'center', focus: true, boundary: expect.any(Function) };
    expect(config()).toEqual({ ...scrollTo, scrollMode: 'if-needed' });
    setViewportWidth(390);
    expect(config()).toEqual({ ...scrollTo, scrollMode: 'always' });
  });

  it('forma xatosi: birinchi xato maydonga o‘tiladi va fokus qo‘yiladi', async () => {
    setViewportWidth(390);
    render(
      <AppProviders>
        <Form>
          <Form.Item name="name" label="Nomi" rules={[{ required: true, message: 'Nomini kiriting' }]}>
            <Input />
          </Form.Item>
          <Button htmlType="submit">Saqlash</Button>
        </Form>
      </AppProviders>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Nomini kiriting')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Nomi')).toHaveFocus());
  });

  it('oyna (Modal) yoki panel (Drawer) ichidagi forma faqat o‘sha oynani suradi — orqadagi sahifa joyida', () => {
    const { boundary } = fieldScrollOptions(true);
    const element = (className: string) => Object.assign(document.createElement('div'), { className });
    if (typeof boundary !== 'function') throw new Error('boundary funksiya bo‘lishi kerak');
    expect(boundary(element('ant-modal-wrap'))).toBe(false);
    expect(boundary(element('ant-drawer-body'))).toBe(false);
    expect(boundary(element('adm-main'))).toBe(true);
    expect(boundary(document.body)).toBe(true);
  });

  it('server xatosi (setFields) dan keyin useScrollToField — o‘sha maydonga o‘tadi va fokus qo‘yadi', async () => {
    setViewportWidth(390);
    function ServerErrorForm() {
      const [form] = Form.useForm();
      const scrollToField = useScrollToField(form);
      return (
        <Form form={form}>
          <Form.Item name="name" label="Nomi">
            <Input />
          </Form.Item>
          <Form.Item name="sku" label="Artikul">
            <Input />
          </Form.Item>
          <Button
            onClick={() => {
              form.setFields([{ name: 'sku', errors: ['Bu artikul band'] }]);
              scrollToField('sku');
            }}
          >
            Saqlash
          </Button>
        </Form>
      );
    }
    render(
      <AppProviders>
        <ServerErrorForm />
      </AppProviders>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Bu artikul band')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Artikul')).toHaveFocus());
  });

  it('ichma-ich API maydoni (attributes.1.value) → antd nomi; Form.List ichidagi maydonga o‘tadi', async () => {
    expect(apiFieldName('attributes.0.value')).toEqual(['attributes', 0, 'value']);
    expect(apiFieldName('sku')).toEqual(['sku']);

    function AttributesForm() {
      const [form] = Form.useForm();
      const scrollToField = useScrollToField(form);
      const error = { field: 'attributes.1.value', message: 'Qiymat juda uzun' };
      return (
        <Form form={form} initialValues={{ attributes: [{ value: 'Paxta' }, { value: 'Ipak' }] }}>
          <Form.List name="attributes">
            {(fields) =>
              fields.map((field) => (
                <Form.Item key={field.key} name={[field.name, 'value']} label={`Qiymat ${field.name}`}>
                  <Input />
                </Form.Item>
              ))
            }
          </Form.List>
          <Button
            onClick={() => {
              form.setFields([{ name: apiFieldName(error.field), errors: [error.message] }]);
              scrollToField(apiFieldName(error.field));
            }}
          >
            Saqlash
          </Button>
        </Form>
      );
    }
    render(
      <AppProviders>
        <AttributesForm />
      </AppProviders>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Qiymat juda uzun')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Qiymat 1')).toHaveFocus());
  });
});
