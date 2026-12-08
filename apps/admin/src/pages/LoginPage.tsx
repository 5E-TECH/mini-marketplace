import { Alert, Button, Checkbox, Form, Input } from 'antd';
import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import type { LoginInput } from '@/api/auth';
import { ApiError, errorMessage } from '@/api/client';
import { ErrorCode } from '@/api/types';
import { parseLoss, safeNextPath } from '@/auth/redirect';
import { useSession } from '@/auth/session';
import { ApiUnavailablePage } from '@/components/ApiUnavailablePage';
import { FullPageSpinner } from '@/components/FullPageSpinner';
import { Logo } from '@/components/Logo';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

const LOSS_TEXT = {
  expired: 'Sessiya tugagan. Davom etish uchun qaytadan kiring.',
  'signed-out': 'Siz boshqa oynada tizimdan chiqdingiz. Davom etish uchun qaytadan kiring.',
} as const;

/**
 * Kirish (minimal forma). Maketdagi to'liq ko'rinish va parolni tiklash — ADM-02.
 * Kirgandan keyin `next` dagi sahifaga qaytadi (TC1), kirgan odam bu sahifani ochsa — o'sha yerga o'tadi.
 */
export function LoginPage() {
  useDocumentTitle('Kirish');
  const { state, login, retry } = useSession();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const loss = parseLoss(params.get('reason'));
  const [form] = Form.useForm<LoginInput>();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state.status === 'loading') return <FullPageSpinner />;
  if (state.status === 'unavailable') return <ApiUnavailablePage error={state.error} onRetry={retry} />;
  if (state.status === 'authenticated' && !state.lost) return <Navigate to={next} replace />;

  const onFinish = async (values: LoginInput) => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await login({ login: values.login.trim(), password: values.password, remember: values.remember });
    } catch (caught) {
      setSubmitting(false);
      if (caught instanceof ApiError && caught.code === ErrorCode.Validation && caught.fields.length) {
        form.setFields(
          caught.fields.map(({ field, message }) => ({ name: field as keyof LoginInput, errors: [message] })),
        );
        return;
      }
      setError(errorMessage(caught));
    }
  };

  return (
    <div className="adm-login">
      <main className="adm-login__card">
        <Logo tone="dark" size="lg" />
        <div>
          <h1 className="adm-login__title">Kirish</h1>
          <p className="adm-muted">Admin hisobingiz maʼlumotlarini kiriting</p>
        </div>
        {loss && !error ? <Alert type="warning" showIcon title={LOSS_TEXT[loss]} /> : null}
        {error ? <Alert type="error" showIcon title={error} role="alert" /> : null}
        <Form<LoginInput>
          form={form}
          layout="vertical"
          requiredMark={false}
          initialValues={{ login: '', password: '', remember: true }}
          onFinish={onFinish}
          disabled={submitting}
        >
          <Form.Item
            label="Login"
            name="login"
            rules={[{ required: true, whitespace: true, message: 'Loginni kiriting' }]}
          >
            {/* oxlint-disable-next-line jsx-a11y/no-autofocus -- alohida kirish sahifasi: ochilgan zahoti yozish */}
            <Input size="large" autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus />
          </Form.Item>
          <Form.Item label="Parol" name="password" rules={[{ required: true, message: 'Parolni kiriting' }]}>
            <Input.Password size="large" autoComplete="current-password" />
          </Form.Item>
          <Form.Item name="remember" valuePropName="checked">
            <Checkbox>Eslab qolish</Checkbox>
          </Form.Item>
          <Button type="primary" htmlType="submit" size="large" block loading={submitting}>
            Kirish
          </Button>
        </Form>
        <p className="adm-muted adm-small">5 marta notoʻgʻri urinishdan keyin kirish 15 daqiqaga bloklanadi.</p>
      </main>
    </div>
  );
}
