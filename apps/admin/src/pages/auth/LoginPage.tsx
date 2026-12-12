import { Alert, Button, Checkbox, Form, Input, type InputRef } from 'antd';
import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { detailNumber } from '@/api/auth';
import { ApiError, errorMessage } from '@/api/client';
import { ErrorCode } from '@/api/types';
import { parseLoss, safeNextPath } from '@/auth/redirect';
import { useSession } from '@/auth/session';
import { ApiUnavailablePage } from '@/components/ApiUnavailablePage';
import { FullPageSpinner } from '@/components/FullPageSpinner';
import { PasswordInput } from '@/components/PasswordInput';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { AuthLayout } from './AuthLayout';
import { normalizeLogin, readAuthNavState, RESET_PATH, withNext } from './paths';
import { formatCountdown, useCountdown } from './useCountdown';
import { useKeepSubmitVisible } from './useKeepSubmitVisible';
import { useSingleFlight } from './useSingleFlight';

interface LoginValues {
  login: string;
  password: string;
  remember: boolean;
}

type LoginFailure =
  /** Login yoki parol xato (TC2); `remaining` — blokgacha qolgan urinishlar */
  | { kind: 'credentials'; remaining?: number }
  /** Blok (TC3): `login` bo'yicha (5 xato) yoki `null` — shu IP'dan so'rovlar juda ko'p */
  | { kind: 'locked'; login: string | null; title: string }
  /** Hisob bloklangan (ADM-13 TC4): parol to'g'ri, lekin Administrator bloklagan — urinish sanalmaydi */
  | { kind: 'account-blocked' }
  | { kind: 'other'; message: string };

const LOSS_TEXT = {
  expired: 'Sessiya tugagan. Davom etish uchun qaytadan kiring.',
  'signed-out': 'Siz boshqa oynada tizimdan chiqdingiz. Davom etish uchun qaytadan kiring.',
} as const;

/** Ekrandagi matn (TC2). API xabari «Login yoki parol noto'g'ri» — kartada shu so'z bilan. */
const INVALID_CREDENTIALS = 'Login yoki parol xato';
const ACCOUNT_BLOCKED = 'Hisobingiz bloklangan';

/**
 * Kirish (maket: AdminLogin). Kirgandan keyin `next` dagi sahifaga qaytadi, kirgan odam bu sahifani ochsa —
 * o'sha yerga (yoki dashboard) o'tadi (C). Xato parolda login maydoni o'z holicha qoladi (TC2), 5 xatodan keyin —
 * blok va qolgan vaqt (TC3). «Eslab qolish» — sessiya brauzer yopilganda ham saqlanadi (TC7, cookie'ni API qo'yadi).
 */
export function LoginPage() {
  useDocumentTitle('Kirish');
  const { state, login, retry } = useSession();
  const location = useLocation();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const loss = parseLoss(params.get('reason'));
  const [nav] = useState(() => readAuthNavState(location.state));

  const [form] = Form.useForm<LoginValues>();
  const typedLogin = Form.useWatch('login', form) ?? nav.login ?? '';
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const lock = useCountdown();
  const { run, pending } = useSingleFlight();
  const passwordRef = useRef<InputRef>(null);
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  useKeepSubmitVisible(panel, submitRef);

  const locked = failure?.kind === 'locked' && lock.seconds > 0 ? failure : null;
  // Blok faqat o'sha login uchun: boshqa login bilan kirish mumkin
  const blocked = locked !== null && (locked.login === null || locked.login === normalizeLogin(typedLogin));

  if (state.status === 'loading') return <FullPageSpinner />;
  if (state.status === 'unavailable') return <ApiUnavailablePage error={state.error} onRetry={retry} />;
  if (state.status === 'authenticated' && !state.lost) return <Navigate to={next} replace />;

  const onFinish = (values: LoginValues) =>
    run(async () => {
      if (blocked) return;
      setFailure(null);
      try {
        await login({ login: values.login.trim(), password: values.password, remember: values.remember });
      } catch (caught) {
        handleFailure(caught, values);
      }
    });

  const handleFailure = (caught: unknown, values: LoginValues) => {
    if (caught instanceof ApiError && caught.status === 429) {
      const seconds = detailNumber(caught, 'retryAfterSeconds');
      if (seconds) {
        lock.start(seconds);
        form.setFieldValue('password', '');
        setFailure(
          caught.code === ErrorCode.LoginLocked
            ? { kind: 'locked', login: normalizeLogin(values.login), title: 'Kirish vaqtincha bloklandi' }
            : { kind: 'locked', login: null, title: caught.message },
        );
        return;
      }
    }
    if (caught instanceof ApiError && caught.code === ErrorCode.InvalidCredentials) {
      setFailure({ kind: 'credentials', remaining: detailNumber(caught, 'remainingAttempts') });
      // Login joyida qoladi, parol qaytadan yoziladi
      form.setFieldValue('password', '');
      passwordRef.current?.focus();
      return;
    }
    if (caught instanceof ApiError && caught.code === ErrorCode.AccountBlocked) {
      setFailure({ kind: 'account-blocked' });
      return;
    }
    if (caught instanceof ApiError && caught.code === ErrorCode.Validation && caught.fields.length) {
      form.setFields(
        caught.fields.map(({ field, message }) => ({ name: field as keyof LoginValues, errors: [message] })),
      );
      return;
    }
    setFailure({ kind: 'other', message: errorMessage(caught) });
  };

  const notice = (() => {
    if (locked) {
      // Boshqa login yozildi — blok unga tegishli emas, xabar ham chiqmaydi (o'sha login qayta yozilsa qaytadi)
      if (!blocked) return null;
      return (
        <Alert
          type="error"
          showIcon
          title={locked.title}
          description={
            <>
              {locked.login ? '5 marta notoʻgʻri urinish boʻldi. ' : null}
              Qayta urinish uchun qolgan vaqt:{' '}
              <span className="adm-auth__timer" role="timer" aria-live="off">
                {formatCountdown(lock.seconds)}
              </span>
            </>
          }
        />
      );
    }
    if (failure?.kind === 'credentials') {
      return (
        <Alert
          type="error"
          showIcon
          title={INVALID_CREDENTIALS}
          description={
            failure.remaining
              ? `Yana ${failure.remaining} ta urinish qoldi, keyin kirish 15 daqiqaga bloklanadi.`
              : undefined
          }
        />
      );
    }
    if (failure?.kind === 'account-blocked') {
      return (
        <Alert
          type="error"
          showIcon
          title={ACCOUNT_BLOCKED}
          description="Kirish uchun Administratorga murojaat qiling."
        />
      );
    }
    if (failure?.kind === 'other') return <Alert type="error" showIcon title={failure.message} />;
    if (failure?.kind === 'locked') {
      return <Alert type="info" showIcon title="Blok vaqti tugadi. Endi qayta urinib koʻrishingiz mumkin." />;
    }
    if (nav.passwordReset) {
      return <Alert type="success" showIcon title="Parol yangilandi. Endi yangi parol bilan kiring." />;
    }
    if (loss) return <Alert type="warning" showIcon title={LOSS_TEXT[loss]} />;
    return null;
  })();

  return (
    <AuthLayout
      tagline="Doʻkoningizni bir joydan boshqaring"
      lead="Mahsulotlar, aksiyalar, buyurtmalar va reklama havolalari — barchasi shu panelda."
    >
      <div ref={setPanel} className="adm-auth__panel">
        <Form<LoginValues>
          form={form}
          className="adm-auth__form"
          layout="vertical"
          requiredMark={false}
          initialValues={{ login: nav.login ?? '', password: '', remember: true }}
          onFinish={onFinish}
        >
          <div className="adm-auth__head">
            <h1 className="adm-auth__title">Kirish</h1>
            <p className="adm-auth__subtitle">Admin hisobingiz maʼlumotlarini kiriting</p>
          </div>
          {notice}
          <Form.Item
            label="Login"
            name="login"
            rules={[{ required: true, whitespace: true, message: 'Loginni kiriting' }]}
          >
            <Input
              size="large"
              placeholder="admin yoki telefon raqam"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={50}
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- alohida kirish sahifasi: ochilgan zahoti yozish
              autoFocus={!nav.login}
            />
          </Form.Item>
          <Form.Item label="Parol" name="password" rules={[{ required: true, message: 'Parolni kiriting' }]}>
            <PasswordInput
              ref={passwordRef}
              size="large"
              placeholder="••••••••"
              autoComplete="current-password"
              maxLength={256}
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- tiklashdan qaytganda login yozilgan, parol qoladi
              autoFocus={Boolean(nav.login)}
            />
          </Form.Item>
          <div className="adm-auth__row">
            <Form.Item name="remember" valuePropName="checked" noStyle>
              <Checkbox className="adm-auth__check">Eslab qolish</Checkbox>
            </Form.Item>
            <Link
              className="adm-auth__link"
              to={withNext(RESET_PATH, next)}
              state={{ login: typedLogin.trim() || undefined }}
            >
              Parolni unutdingizmi?
            </Link>
          </div>
          <Button
            ref={submitRef}
            type="primary"
            htmlType="submit"
            size="large"
            block
            loading={pending}
            disabled={blocked}
          >
            Kirish
          </Button>
          <p className="adm-auth__note">5 marta notoʻgʻri urinishdan keyin kirish 15 daqiqaga bloklanadi.</p>
        </Form>
      </div>
    </AuthLayout>
  );
}
