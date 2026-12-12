import { Alert, Button, Checkbox, Form, Input, type InputProps, type InputRef } from 'antd';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { authApi, detailNumber, ResetErrorCode } from '@/api/auth';
import { ApiError, errorMessage } from '@/api/client';
import { ErrorCode } from '@/api/types';
import { passwordAccepted, passwordRules, passwordTooLong, repeatMismatch } from '@/auth/password-rules';
import { PasswordInput } from '@/components/PasswordInput';
import { PasswordRules } from '@/components/PasswordRules';
import { emptyCode, CODE_LENGTH } from './code';
import { CodeInput, type CodeInputHandle } from './CodeInput';
import { normalizeLogin } from './paths';
import { formatCountdown, useCountdown } from './useCountdown';
import { useSingleFlight } from './useSingleFlight';

const RESEND_FALLBACK_SECONDS = 45;

function StepHead({ title, children }: { title: string; children: string }) {
  return (
    <div className="adm-auth__head">
      <h1 className="adm-auth__title">{title}</h1>
      <p className="adm-auth__subtitle">{children}</p>
    </div>
  );
}

function ErrorText({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="adm-auth__error">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16h.01" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

/**
 * «Takrorlang» maydoni: parol talablari (`describedBy`) Form.Item xato matni chiqqanda ham tavsifda qoladi
 * (Form.Item `aria-describedby` ni o'zining `_help` id siga almashtiradi).
 */
function RepeatInput({ describedBy, ...props }: InputProps & { describedBy?: string }) {
  const ariaDescribedBy = [props['aria-describedby'], describedBy].filter(Boolean).join(' ') || undefined;
  return <Input {...props} aria-describedby={ariaDescribedBy} />;
}

const retryAfter = (error: unknown) =>
  error instanceof ApiError && error.status === 429 ? detailNumber(error, 'retryAfterSeconds') : undefined;

// --- 1-qadam: login ------------------------------------------------------------

interface RequestStepProps {
  initialLogin: string;
  /** Shu login (yozilganicha) uchun kod yaqinda yuborilgan va hali amal qiladimi */
  hasCode(login: string): boolean;
  submitRef: RefObject<HTMLButtonElement | null>;
  /** Kod so'raydi va 2-qadamga o'tadi; xato bo'lsa tashlaydi */
  onSend(login: string): Promise<void>;
  /** Shu login uchun kod yaqinda yuborilgan — 2-qadamga, qayta yuborish shuncha soniyadan keyin */
  onResume(login: string, waitSeconds: number): void;
}

export function RequestStep({ initialLogin, hasCode, submitRef, onSend, onResume }: RequestStepProps) {
  const [form] = Form.useForm<{ login: string }>();
  const typed = Form.useWatch('login', form) ?? initialLogin;
  /** `login` — kutish shu login uchun (normallashgan), `value` — u qanday yozilgan */
  const [error, setError] = useState<{ message: string; login?: string; value?: string } | null>(null);
  const wait = useCountdown();
  const { run, pending } = useSingleFlight();
  // Kutish faqat o'sha login uchun (boshqa login bilan so'rash mumkin)
  const waiting = error?.login !== undefined && error.login === normalizeLogin(typed) && wait.seconds > 0;

  const onFinish = ({ login }: { login: string }) =>
    run(async () => {
      if (waiting) return;
      const value = login.trim();
      setError(null);
      try {
        await onSend(value);
      } catch (caught) {
        const seconds = retryAfter(caught);
        if (seconds !== undefined) {
          if (hasCode(value)) return onResume(value, seconds);
          wait.start(seconds);
          setError({ message: 'Kodni qayta soʻrash uchun biroz kuting.', login: normalizeLogin(value), value });
          return;
        }
        if (caught instanceof ApiError && caught.code === ErrorCode.Validation && caught.fields.length) {
          form.setFields(caught.fields.map(({ field, message }) => ({ name: field as 'login', errors: [message] })));
          return;
        }
        setError({ message: errorMessage(caught) });
      }
    });

  return (
    <Form
      form={form}
      className="adm-auth__form"
      layout="vertical"
      requiredMark={false}
      initialValues={{ login: initialLogin }}
      onFinish={onFinish}
    >
      <StepHead title="Parolni tiklash">
        Loginingizni kiriting — 6 xonali kod hisobingizga bogʻlangan Telegramga keladi.
      </StepHead>
      <Form.Item label="Login" name="login" rules={[{ required: true, whitespace: true, message: 'Loginni kiriting' }]}>
        <Input
          size="large"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={50}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- tiklash sahifasi faqat shu maydon bilan ochiladi
          autoFocus
        />
      </Form.Item>
      <div className="adm-auth__info">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M22 2L11 13" />
          <path d="M22 2l-7 20-4-9-9-4 20-7z" />
        </svg>
        <span>
          Kod «Tarvuz market admin» botidan keladi. Telegram bogʻlanmagan boʻlsa, Administrator bilan bogʻlaning — u
          parolni Sozlamalar › Adminlar boʻlimidan yangilaydi.
        </span>
      </div>
      {/* Kutish xabari faqat o'sha login yozilgan va vaqt tugamagan paytda (aks holda tugma faol — xabar chalg'itadi) */}
      {error && (error.login === undefined || waiting) ? (
        <ErrorText>
          {error.message}
          {waiting ? (
            <>
              {' '}
              Qolgan vaqt:{' '}
              <span className="adm-auth__timer" role="timer" aria-live="off">
                {formatCountdown(wait.seconds)}
              </span>
            </>
          ) : null}
        </ErrorText>
      ) : null}
      {waiting && error?.value ? (
        // 429 kod yaqinda yuborilganini ham, IP chegarasini ham bildiradi — kod kelganini faqat odam biladi
        <button
          type="button"
          className="adm-auth__textbtn"
          onClick={() => error.value && onResume(error.value, wait.seconds)}
        >
          Kod kelgan boʻlsa, kiriting
        </button>
      ) : null}
      <Button ref={submitRef} type="primary" htmlType="submit" size="large" block loading={pending} disabled={waiting}>
        Kod yuborish
      </Button>
    </Form>
  );
}

// --- 2-qadam: Telegram kodi ----------------------------------------------------

interface CodeStepProps {
  login: string;
  codeTtlSeconds: number;
  /** «Qayta yuborish» faol bo'lguncha qolgan soniyalar */
  resendSeconds: number;
  submitRef: RefObject<HTMLButtonElement | null>;
  /** Yangi kod so'raydi; u amal qiladigan soniyalarni qaytaradi */
  onResend(): Promise<number>;
  /** Qayta yuborish rad etildi (429) — shuncha kutish */
  onCooldown(seconds: number): void;
  onChangeLogin(): void;
  /** Kod endi ishlamaydi (urinishlar tugadi yoki muddat o'tdi) — API uni o'chirgan */
  onCodeDead(): void;
  onVerified(resetToken: string): void;
}

const DEAD_CODE = 'Bu kod endi ishlamaydi: muddati tugagan yoki urinishlar tugagan. Yangi kod soʻrang.';

const toMinutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));

/** Server rad etgan kod va uning xabari */
interface RejectedCode {
  code: string;
  message: string;
}

interface CodeError {
  message: string;
  /** Kataklar qizil (noto'g'ri kod) */
  invalid: boolean;
  /** Kod endi ishlamaydi — faqat yangi kod so'rash mumkin */
  expired?: boolean;
}

export function CodeStep(props: CodeStepProps) {
  const {
    login,
    codeTtlSeconds,
    resendSeconds,
    submitRef,
    onResend,
    onCooldown,
    onChangeLogin,
    onCodeDead,
    onVerified,
  } = props;
  const [code, setCode] = useState(emptyCode);
  const [error, setError] = useState<CodeError | null>(null);
  /**
   * Server rad etgan kod: raqam o'zgarmaguncha qayta yuborilmaydi (tez javobdan keyingi 2-3-bosish yoki Enter
   * har safar API'dagi 5 urinishdan birini yeb qo'yardi). Ref — bosish qayta chizishdan oldin kelsa ham.
   */
  const [rejected, setRejected] = useState<RejectedCode | null>(null);
  const rejectedRef = useRef<RejectedCode | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const codeRef = useRef<CodeInputHandle>(null);
  const verify = useSingleFlight();
  const resend = useSingleFlight();
  const errorId = useId();
  const minutes = toMinutes(codeTtlSeconds);

  // 2-qadam ochilganda — birinchi katakka
  useEffect(() => {
    codeRef.current?.focus(0);
  }, []);

  const reject = (value: RejectedCode | null) => {
    rejectedRef.current = value;
    setRejected(value);
  };
  /** O'sha rad etilgan kod yana yozilgan — xabari qaytadi («Davom etish» nega yopiqligi ko'rinsin) */
  const showRejected = (value: RejectedCode) => setError({ message: value.message, invalid: true });

  const onCodeChange = (next: string[]) => {
    setCode(next);
    if (error?.expired) return;
    const value = rejectedRef.current;
    // Qayta kiritilmoqda — qizil holat olib tashlanadi; tahrirdan keyin yana rad etilgan kod chiqsa — uning xabari
    if (value && next.join('') === value.code) showRejected(value);
    else if (error) setError(null);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void verify.run(async () => {
      if (error?.expired || resend.pending) return;
      const value = code.join('');
      if (value === rejectedRef.current?.code) {
        showRejected(rejectedRef.current);
        codeRef.current?.focus(0);
        return;
      }
      if (value.length < CODE_LENGTH) {
        setError({ message: `Kodning ${CODE_LENGTH} ta raqamini kiriting.`, invalid: false });
        codeRef.current?.focus();
        return;
      }
      setError(null);
      setStatus(null);
      try {
        const { resetToken } = await authApi.passwordReset.verify(login, value);
        onVerified(resetToken);
      } catch (caught) {
        if (caught instanceof ApiError && caught.code === ResetErrorCode.InvalidCode) {
          const remaining = detailNumber(caught, 'remainingAttempts') ?? 0;
          if (remaining > 0) {
            const rejection = {
              code: value,
              message: `Kod notoʻgʻri. Yana ${remaining} ta urinish qoldi — keyin yangi kod soʻraladi.`,
            };
            reject(rejection);
            showRejected(rejection);
            // Qayta kiritish: birinchi katakdan, yozilgani almashadi
            codeRef.current?.focus(0);
          } else {
            setError({ message: DEAD_CODE, invalid: true, expired: true });
            onCodeDead();
          }
          return;
        }
        setError({ message: errorMessage(caught), invalid: false });
      }
    });
  };

  const onResendClick = () =>
    void resend.run(async () => {
      if (verify.pending) return;
      // Eski kod yangisi bilan birga yuborilmasin; xato (eskirgan kod) esa javob kelguncha qoladi
      setStatus(null);
      setCode(emptyCode());
      reject(null);
      try {
        const ttl = await onResend();
        // Kataklar yoqilsin (eskirgan kod holati olib tashlanadi) — keyin fokus
        flushSync(() => setError(null));
        // Yangi kodning muddati — serverdan (qayta yuklangandan keyin eski kodning qolgan daqiqalari emas)
        setStatus(`Yangi kod yuborildi. U ${toMinutes(ttl)} daqiqa amal qiladi.`);
        codeRef.current?.focus(0);
      } catch (caught) {
        const seconds = retryAfter(caught);
        if (seconds !== undefined) onCooldown(seconds || RESEND_FALLBACK_SECONDS);
        // Sabab ko'rinsin (IP bo'yicha cheklovda kutish 15 daqiqagacha); eskirgan kod eskirganligicha qoladi
        setError((prev) => ({
          message:
            seconds === undefined
              ? errorMessage(caught)
              : prev?.expired
                ? 'Bu kod endi ishlamaydi. Juda koʻp soʻrov boʻldi — yangi kodni vaqt tugagach soʻrang.'
                : 'Juda koʻp soʻrov boʻldi — yangi kodni vaqt tugagach soʻrang. Telegramga kelgan kodni kiritishingiz mumkin.',
          invalid: prev?.expired ?? false,
          expired: prev?.expired,
        }));
      }
    });

  const expired = error?.expired === true;

  return (
    <form className="adm-auth__form" noValidate onSubmit={onSubmit}>
      <StepHead title="Kodni kiriting">
        {`«Tarvuz market admin» boti Telegramga ${CODE_LENGTH} xonali kod yubordi. Kod ${minutes} daqiqa amal qiladi.`}
      </StepHead>
      <CodeInput
        ref={codeRef}
        value={code}
        onChange={onCodeChange}
        invalid={error?.invalid ?? false}
        disabled={expired}
        describedBy={error ? errorId : undefined}
      />
      {error ? <ErrorText id={errorId}>{error.message}</ErrorText> : null}
      <p role="status" className="adm-auth__status">
        {status}
      </p>
      <div className="adm-auth__row">
        <button
          type="button"
          className="adm-auth__textbtn"
          disabled={resendSeconds > 0 || resend.pending || verify.pending}
          onClick={onResendClick}
        >
          {resendSeconds > 0 ? (
            <>
              Qayta yuborish <span className="adm-auth__time">{formatCountdown(resendSeconds)}</span>
            </>
          ) : (
            'Kodni qayta yuborish'
          )}
        </button>
        {/* So'rov ketayotganda boshqa qadamga o'tilmaydi: kechikkan javob sahifani orqaga sakratmasin */}
        <button
          type="button"
          className="adm-auth__textbtn"
          disabled={verify.pending || resend.pending}
          onClick={onChangeLogin}
        >
          Loginni oʻzgartirish
        </button>
      </div>
      <Button
        ref={submitRef}
        type="primary"
        htmlType="submit"
        size="large"
        block
        loading={verify.pending}
        disabled={expired || resend.pending || code.join('') === rejected?.code}
      >
        Davom etish
      </Button>
    </form>
  );
}

// --- 3-qadam: yangi parol ------------------------------------------------------

interface PasswordValues {
  newPassword: string;
  repeat: string;
  logoutOtherDevices: boolean;
}

interface PasswordStepProps {
  login: string;
  resetToken: string;
  submitRef: RefObject<HTMLButtonElement | null>;
  onDone(logoutOtherDevices: boolean): void;
  /** Token eskirdi — 1-qadamdan */
  onRestart(): void;
}

export function PasswordStep({ login, resetToken, submitRef, onDone, onRestart }: PasswordStepProps) {
  const [form] = Form.useForm<PasswordValues>();
  const password = Form.useWatch('newPassword', form) ?? '';
  const repeat = Form.useWatch('repeat', form) ?? '';
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; expired: boolean } | null>(null);
  /** «Takrorlang» yozib bo'lindi (maydondan chiqildi yoki keyin yangi parol o'zgartirildi) */
  const [repeatSettled, setRepeatSettled] = useState(false);
  const { run, pending } = useSingleFlight();
  const passwordRef = useRef<InputRef>(null);
  const rulesId = useId();

  const rules = passwordRules(password, repeat);
  const tooLong = passwordTooLong(password);
  const accepted = passwordAccepted(password, repeat);
  // Yozilayotganda (takror hali yangi parolning boshi) — xabar yo'q; yozib bo'lingach har qanday farq — xabar
  const mismatch = repeat !== '' && repeat !== password && (repeatSettled || repeatMismatch(password, repeat));
  const passwordHelp = tooLong ? (
    'Koʻpi bilan 128 belgi'
  ) : fieldError ? (
    // Server rad etdi (masalan, eski parol bilan bir xil) — ekran o'quvchi ham eshitsin
    <span role="alert">{fieldError}</span>
  ) : null;

  const onFinish = (values: PasswordValues) =>
    run(async () => {
      if (!passwordAccepted(values.newPassword, values.repeat) || failure?.expired || fieldError) return;
      setFailure(null);
      try {
        await authApi.passwordReset.confirm({
          resetToken,
          newPassword: values.newPassword,
          logoutOtherDevices: values.logoutOtherDevices,
        });
        onDone(values.logoutOtherDevices);
      } catch (caught) {
        if (caught instanceof ApiError && caught.code === ResetErrorCode.InvalidToken) {
          setFailure({ message: 'Tiklash vaqti tugadi yoki bu kod ishlatilgan. Qaytadan boshlang.', expired: true });
          return;
        }
        const message = caught instanceof ApiError ? caught.fieldError('newPassword') : undefined;
        if (message) {
          setFieldError(message);
          passwordRef.current?.focus();
        } else setFailure({ message: errorMessage(caught), expired: false });
      }
    });

  return (
    <Form<PasswordValues>
      form={form}
      className="adm-auth__form"
      layout="vertical"
      requiredMark={false}
      initialValues={{ newPassword: '', repeat: '', logoutOtherDevices: true }}
      onValuesChange={(changed: Partial<PasswordValues>, all: PasswordValues) => {
        if ('newPassword' in changed) {
          setFieldError(null);
          if (all.repeat) setRepeatSettled(true);
        }
        if ('repeat' in changed) setRepeatSettled(false);
      }}
      onFinish={onFinish}
    >
      <StepHead title="Yangi parol">Oldingi parollardan farq qiladigan yangi parol oʻylab toping.</StepHead>
      {/* Parol menejeri yangi parolni qaysi loginga saqlashni bilsin */}
      <input type="text" name="username" autoComplete="username" value={login} readOnly hidden />
      <Form.Item
        label="Yangi parol"
        name="newPassword"
        validateStatus={passwordHelp ? 'error' : undefined}
        help={passwordHelp ?? undefined}
      >
        <PasswordInput
          ref={passwordRef}
          size="large"
          autoComplete="new-password"
          describedBy={rulesId}
          aria-invalid={passwordHelp ? true : undefined}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- kod tasdiqlangach shu maydonga
          autoFocus
        />
      </Form.Item>
      <Form.Item
        label="Takrorlang"
        name="repeat"
        validateStatus={mismatch ? 'error' : undefined}
        // Ekran o'quvchi ham eshitsin (Ant Design xato matnida jonli hudud yo'q)
        help={mismatch ? <span role="alert">Parollar mos emas</span> : undefined}
      >
        <RepeatInput
          size="large"
          type="password"
          autoComplete="new-password"
          describedBy={rulesId}
          aria-invalid={mismatch || undefined}
          onBlur={() => setRepeatSettled(true)}
        />
      </Form.Item>
      <PasswordRules id={rulesId} rules={rules} />
      <Form.Item name="logoutOtherDevices" valuePropName="checked" noStyle>
        <Checkbox className="adm-auth__check">Boshqa qurilmalardan chiqarish</Checkbox>
      </Form.Item>
      {failure ? (
        <Alert
          type="error"
          showIcon
          title={failure.message}
          action={failure.expired ? <Button onClick={onRestart}>Qaytadan boshlash</Button> : undefined}
        />
      ) : null}
      <Button
        ref={submitRef}
        type="primary"
        htmlType="submit"
        size="large"
        block
        loading={pending}
        // Server shu parolni rad etdi — o'zgartirilmaguncha qayta yuborilmaydi
        disabled={!accepted || failure?.expired || fieldError !== null}
      >
        Parolni saqlash
      </Button>
    </Form>
  );
}

// --- muvaffaqiyat --------------------------------------------------------------

export function DoneStep({ loggedOutOthers, onLogin }: { loggedOutOthers: boolean; onLogin(): void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <div className="adm-auth__form">
      <span className="adm-auth__done-icon" aria-hidden="true">
        <svg
          width="30"
          height="30"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          focusable="false"
        >
          <path d="M5 12l5 5 9-10" />
        </svg>
      </span>
      <div role="status" className="adm-auth__head">
        <h1 ref={headingRef} tabIndex={-1} className="adm-auth__title">
          Parol yangilandi
        </h1>
        <p className="adm-auth__subtitle">
          {loggedOutOthers
            ? 'Endi yangi parol bilan kiring. Boshqa qurilmalardagi seanslar yopildi, oʻzgarish harakatlar jurnaliga yozildi.'
            : 'Endi yangi parol bilan kiring. Oʻzgarish harakatlar jurnaliga yozildi.'}
        </p>
      </div>
      <Button type="primary" size="large" block onClick={onLogin}>
        Kirish
      </Button>
    </div>
  );
}
