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
import { isCodeSentFor, readSentCode, rememberSentCode, type SentCode } from './sent-code';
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

const secondsUntil = (time: number, now: number) => Math.max(0, Math.ceil((time - now) / 1000));

/**
 * Sahifa ochilganda: shu varaqda yaqinda kod yuborilgan bo'lsa (telefon varaqni Telegram'dan qaytganda qayta yuklagan) —
 * o'sha login uchun kod kiritishdan davom etiladi, yangi kod so'ralmaydi (Telegram'dagisi bekor bo'lmasin).
 * Kirish sahifasidan boshqa login bilan kelinsa — 1-qadamdan.
 */
function restore(navLogin: string | undefined) {
  const now = Date.now();
  const sent = readSentCode(now);
  if (!sent || (navLogin && normalizeLogin(navLogin) !== sent.login)) return { sent, resume: null };
  return {
    sent,
    resume: {
      login: navLogin ?? sent.login,
      ttl: Math.max(1, secondsUntil(sent.until, now)),
      resendSeconds: secondsUntil(sent.resendUntil, now),
    },
  };
}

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
  const [initial] = useState(() => restore(nav.login));
  const resumed = initial.resume !== null;

  const [step, setStep] = useState<Step>(resumed ? 'code' : 'login');
  const [login, setLogin] = useState(initial.resume?.login ?? nav.login ?? '');
  /** Kod qaysi login uchun so'ralgan; sahifa qayta yuklansa ham — kod amal qilguncha */
  const [sent, setSent] = useState<SentCode | null>(initial.sent);
  const [codeTtl, setCodeTtl] = useState(initial.resume?.ttl ?? DEFAULT_CODE_TTL);
  const resend = useCountdown(initial.resume?.resendSeconds ?? 0);
  const [resetToken, setResetToken] = useState('');
  const [loggedOutOthers, setLoggedOutOthers] = useState(true);

  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  useKeepSubmitVisible(panel, submitRef);

  // Sahifa ochilgan qadamda (1-qadam yoki qayta yuklangandagi kod): sessiya tekshiruvi tugasin; kirgan odam — dashboard
  // (yoki `next`). Oqim o'rtasida (kod tasdiqlangach) sahifa almashmaydi.
  if (step === 'login' || (resumed && step === 'code')) {
    if (state.status === 'loading') return <FullPageSpinner />;
    if (state.status === 'unavailable') return <ApiUnavailablePage error={state.error} onRetry={retry} />;
    if (state.status === 'authenticated' && !state.lost) return <Navigate to={next} replace />;
  }

  const updateSent = (next: SentCode | null) => {
    setSent(next);
    rememberSentCode(next);
  };

  /** Kod so'rash (1-qadam va «Qayta yuborish»). Yangi kod amal qiladigan soniyalarni qaytaradi; xatoni chaqiruvchi ko'rsatadi. */
  const sendCode = async (value: string): Promise<number> => {
    const response = await authApi.passwordReset.request(value);
    const ttl = response.codeTtlSeconds || DEFAULT_CODE_TTL;
    const now = Date.now();
    setLogin(value);
    updateSent({
      login: normalizeLogin(value),
      until: now + ttl * 1000,
      resendUntil: now + response.resendAfterSeconds * 1000,
    });
    setCodeTtl(ttl);
    resend.start(response.resendAfterSeconds);
    return ttl;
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
            hasCode={(value) => isCodeSentFor(sent, normalizeLogin(value))}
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
            // Urinishlar tugadi yoki muddat o'tdi (API kodni o'chirgan) — 429 da unga qaytilmaydi
            onCodeDead={() => updateSent(null)}
            onVerified={(token) => {
              // Kod ishlatildi (API uni o'chiradi) — endi 429 da unga qaytilmaydi
              updateSent(null);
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
