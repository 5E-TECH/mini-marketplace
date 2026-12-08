import './password.css';
import { Input, type InputProps, type InputRef } from 'antd';
import { useState, type Ref } from 'react';

/**
 * Parol maydoni «Parolni koʻrsatish» tugmasi bilan (maket: AdminLogin, AdminReset). Tugma — haqiqiy `<button>`:
 * klaviatura bilan ham bosiladi, holati `aria-pressed`, telefonda 44 px.
 */
type PasswordInputProps = Omit<InputProps, 'type' | 'suffix'> & {
  ref?: Ref<InputRef>;
  /**
   * Doim tavsif bo'lib qoladigan element id si (masalan, parol talablari). `aria-describedby` ni Form.Item
   * xato/yordam matni chiqqanda o'zinikiga almashtiradi — bu id unga qo'shiladi.
   */
  describedBy?: string;
};

export function PasswordInput({ ref, describedBy, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const ariaDescribedBy = [props['aria-describedby'], describedBy].filter(Boolean).join(' ') || undefined;
  return (
    <Input
      {...props}
      ref={ref}
      aria-describedby={ariaDescribedBy}
      type={visible ? 'text' : 'password'}
      className={['adm-password', props.className].filter(Boolean).join(' ')}
      suffix={
        <button
          type="button"
          className="adm-password__toggle"
          aria-label="Parolni koʻrsatish"
          aria-pressed={visible}
          disabled={props.disabled}
          // Bosilganda maydondan fokus ketmasin (telefonda klaviatura yopilmasin)
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            // Klaviaturadan bosilganda (Enter/Space) fokus tugmada qolsin: Ant Design o'rami bosishni maydonga
            // o'tkazadi, keyingi Space parolga bo'sh joy bo'lib yozilardi
            if (event.detail === 0) event.stopPropagation();
            setVisible((value) => !value);
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
            {visible ? <path d="M4 4l16 16" /> : null}
          </svg>
        </button>
      }
    />
  );
}
