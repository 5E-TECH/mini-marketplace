import './password.css';
import type { PasswordRule } from '@/auth/password-rules';

/**
 * Parol talablari ro'yxati (maket: AdminReset, 3-qadam): bajarilgani yashil belgi bilan, qolgani kulrang.
 * Ekran o'quvchi uchun har qatorda holat matni bor.
 */
export function PasswordRules({ rules, id }: { rules: PasswordRule[]; id?: string }) {
  return (
    <ul id={id} className="adm-rules" aria-label="Parol talablari">
      {rules.map((rule) => (
        <li key={rule.key} className={`adm-rules__item${rule.met ? ' adm-rules__item--met' : ''}`}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={rule.met ? 2.4 : 2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            {rule.met ? <path d="M5 12l5 5 9-10" /> : <circle cx="12" cy="12" r="7" />}
          </svg>
          <span>{rule.label}</span>
          <span className="sr-only">{rule.met ? ' — bajarildi' : ' — bajarilmagan'}</span>
        </li>
      ))}
    </ul>
  );
}
