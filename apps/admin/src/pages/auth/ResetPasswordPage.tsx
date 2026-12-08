import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { authApi } from '@/api/auth';
import { LOGIN_PATH, safeNextPath } from '@/auth/redirect';
import { useSession } from '@/auth/session';
import { ApiUnavailablePage } from '@/components/ApiUnavailablePage';
import { FullPageSpinner } from '@/components/FullPageSpinner';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { AuthLayout } from './AuthLayout';
import { normalizeLogin, readAuthNavState, withNext } from './paths';
import { CodeStep, DoneStep, PasswordStep, RequestStep } from './reset-steps';
import { readSentFor, rememberSentFor } from './sent-code';
import { useCountdown } from './useCountdown';
import { useKeepSubmitVisible } from './useKeepSubmitVisible';

type Step = 'login' | 'code' | 'password' | 'done';

const STEPS: { step: Step; label: string }[] = [
  { step: 'login', label: '1. Login' },
  { step: 'code', label: '2. Kod' },
  { step: 'password', label: '3. Yangi parol' },
];

/** Kod amal qilish muddati — API javobi kelguncha (apps/api: RESET_CODE_TTL_SECONDS) */
const DEFAULT_CODE_TTL = 600;

function StepIndicator({ current }: { current: Step }) {
  const currentIndex = STEPS.findIndex((item) => item.step === current);
  return (
    <ol className="adm-steps" aria-label="Bosqichlar">
      {STEPS.map(({ step, label }, index) => {
        const state = index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'todo';
        return (
          <li
            key={step}
            className={`adm-steps__item adm-steps__item--${state}`}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className="adm-steps__bar" aria-hidden="true" />
            <span className="adm-steps__label">
              {label}
              {state === 'done' ? <span className="sr-only"> — bajarildi</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Parolni tiklash, 3 qadam (maket: AdminReset): login → Telegram'dagi 6 xonali kod → yangi parol → muvaffaqiyat,
 * keyin kirish sahifasi (login yozilgan holda) — yangi parol bilan kirish (TC4).
 * Qayta yuborish vaqti sahifa darajasida: «Loginni oʻzgartirish» bosilib qaytilsa ham sanoq davom etadi.
 */
export default function ResetPasswordPage() {
  useDocumentTitle('Parolni tiklash');
  const { state, retry } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const [nav] = useState(() => readAuthNavState(location.state));

  const [step, setStep] = useState<Step>('login');
  const [login, setLogin] = useState(nav.login ?? '');
  /** Kod qaysi login uchun so'ralgan (normallashgan); sahifa qayta yuklansa ham — kod amal qilguncha */
  const [sentFor, setSentFor] = useState(readSentFor);
  const [codeTtl, setCodeTtl] = useState(DEFAULT_CODE_TTL);
  const resend = useCountdown();
  const [resetToken, setResetToken] = useState('');
  const [loggedOutOthers, setLoggedOutOthers] = useState(true);

  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  useKeepSubmitVisible(panel, submitRef);

  // Birinchi qadamda: sessiya tekshiruvi tugasin; kirgan odam — dashboard (yoki `next`)
  if (step === 'login') {
    if (state.status === 'loading') return <FullPageSpinner />;
    if (state.status === 'unavailable') return <ApiUnavailablePage error={state.error} onRetry={retry} />;
    if (state.status === 'authenticated' && !state.lost) return <Navigate to={next} replace />;
  }

  /** Kod so'rash (1-qadam va «Qayta yuborish»). Xatoni chaqiruvchi ko'rsatadi. */
  const sendCode = async (value: string) => {
    const response = await authApi.passwordReset.request(value);
    const ttl = response.codeTtlSeconds || DEFAULT_CODE_TTL;
    setLogin(value);
    setSentFor(normalizeLogin(value));
    rememberSentFor(normalizeLogin(value), ttl);
    setCodeTtl(ttl);
    resend.start(response.resendAfterSeconds);
  };

  /** Shu login uchun kod yaqinda so'ralgan — yangisini kutmasdan kiritish mumkin */
  const resumeCode = (value: string, waitSeconds: number) => {
    setLogin(value);
    resend.start(waitSeconds);
    setStep('code');
  };

  const toLogin = () =>
    navigate(withNext(LOGIN_PATH, next), { replace: true, state: { login, passwordReset: step === 'done' } });

  return (
    <AuthLayout
      tagline="Parolni bir daqiqada tiklang"
      lead="Tasdiqlash kodi doʻkonning Telegram boti orqali keladi — SMS kerak emas."
    >
      <div ref={setPanel} className="adm-auth__panel">
        <Link className="adm-auth__link adm-auth__back" to={withNext(LOGIN_PATH, next)} state={{ login }}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
          Kirishga qaytish
        </Link>
        {step !== 'done' ? <StepIndicator current={step} /> : null}
        {step === 'login' ? (
          <RequestStep
            initialLogin={login}
            sentFor={sentFor}
            submitRef={submitRef}
            onSend={async (value) => {
              await sendCode(value);
              setStep('code');
            }}
            onResume={resumeCode}
          />
        ) : null}
        {step === 'code' ? (
          <CodeStep
            login={login}
            codeTtlSeconds={codeTtl}
            resendSeconds={resend.seconds}
            submitRef={submitRef}
            onResend={() => sendCode(login)}
            onCooldown={(seconds) => resend.start(seconds)}
            onChangeLogin={() => setStep('login')}
            onVerified={(token) => {
              // Kod ishlatildi (API uni o'chiradi) — endi 429 da unga qaytilmaydi
              setSentFor(null);
              rememberSentFor(null);
              setResetToken(token);
              setStep('password');
            }}
          />
        ) : null}
        {step === 'password' ? (
          <PasswordStep
            login={login}
            resetToken={resetToken}
            submitRef={submitRef}
            onRestart={() => {
              setResetToken('');
              setStep('login');
            }}
            onDone={(logoutOtherDevices) => {
              setResetToken('');
              setLoggedOutOthers(logoutOtherDevices);
              setStep('done');
            }}
          />
        ) : null}
        {step === 'done' ? <DoneStep loggedOutOthers={loggedOutOthers} onLogin={toLogin} /> : null}
      </div>
    </AuthLayout>
  );
}
