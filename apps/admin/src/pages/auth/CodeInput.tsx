import { useImperativeHandle, useRef, type ClipboardEvent, type KeyboardEvent, type Ref } from 'react';
import { CODE_LENGTH, extractCode, fillCode } from './code';

export interface CodeInputHandle {
  /** Katakka fokus (standart: birinchi bo'sh katak) va ichidagini belgilash — yozilsa almashadi */
  focus(index?: number): void;
}

interface CodeInputProps {
  value: readonly string[];
  onChange(next: string[]): void;
  invalid?: boolean;
  disabled?: boolean;
  /** Xato matni elementining id si */
  describedBy?: string;
  ref?: Ref<CodeInputHandle>;
}

/**
 * 6 ta katak (maket: AdminReset, 2-qadam). Telefonda ham ishlaydi (S):
 * - ketma-ket yozish — har raqamdan keyin keyingi katak (xatodan keyin qayta yozilganda ham: yozilgani almashadi);
 * - nusxadan qo'yish (Ctrl+V, klaviaturadagi «Qo'yish», iOS kod taklifi) — hammasi birdan;
 * - Backspace bo'sh katakda — oldingisiga qaytib o'chiradi; ← → — kataklar orasida.
 * `maxLength` yo'q: Android klaviaturasi nusxani `input` hodisasi bilan beradi, 1 belgiga kesilib qolmasin.
 */
export function CodeInput({ value, onChange, invalid = false, disabled = false, describedBy, ref }: CodeInputProps) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  const focusBox = (index: number) => {
    const input = inputs.current[Math.max(0, Math.min(index, CODE_LENGTH - 1))];
    input?.focus();
    input?.select();
  };

  useImperativeHandle(ref, () => ({
    focus(index) {
      const firstEmpty = value.findIndex((digit) => !digit);
      focusBox(index ?? (firstEmpty === -1 ? 0 : firstEmpty));
    },
  }));

  const write = (index: number, digits: string) => {
    const { code, focus } = fillCode(value, index, digits);
    onChange(code);
    focusBox(focus);
  };

  const onInput = (index: number, input: HTMLInputElement) => {
    const raw = input.value;
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      const code = [...value];
      code[index] = '';
      onChange(code);
      return;
    }
    if (digits.length === 1) return write(index, digits);
    // Katakda raqam bor edi va belgilanmagan holda yozildi/qo'yildi: yangisi — kursorgacha bo'lgan oxirgi
    // `raw.length - 1` belgi (eski raqam qo'shilib, kod buzilmasin: «4» + «482120» ≠ «448212»).
    // Eski raqam belgilangan bo'lib almashgan bo'lsa (`raw` o'zi to'liq kod) — `raw` olinadi.
    if (value[index] && raw.length > 1) {
      const end = input.selectionStart ?? raw.length;
      const fresh = extractCode(raw.slice(Math.max(0, end - (raw.length - 1)), end));
      if (fresh.length === CODE_LENGTH || (fresh && extractCode(raw).length < CODE_LENGTH)) {
        return write(index, fresh);
      }
    }
    // Avtoto'ldirish yoki klaviaturadan qo'yilgan nusxa
    write(index, extractCode(raw));
  };

  const onPaste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const digits = extractCode(event.clipboardData.getData('text'));
    if (digits) write(index, digits);
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    // Raqam tugmasi — to'g'ridan-to'g'ri: katakdagi raqam bilan bir xil bo'lsa ham keyingisiga o'tadi
    // (qiymat o'zgarmasa `input` hodisasi foydasiz). Telefon klaviaturasi «Unidentified» bersa — `onInput` ishlaydi.
    if (/^\d$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      write(index, event.key);
    } else if (event.key === 'Backspace' && !value[index] && index > 0) {
      event.preventDefault();
      const code = [...value];
      code[index - 1] = '';
      onChange(code);
      focusBox(index - 1);
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      focusBox(index - 1);
    } else if (event.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
      event.preventDefault();
      focusBox(index + 1);
    }
  };

  return (
    <div role="group" aria-label="Tasdiqlash kodi" className={`adm-code${invalid ? ' adm-code--invalid' : ''}`}>
      {Array.from({ length: CODE_LENGTH }, (_, index) => (
        <input
          key={index}
          ref={(element) => {
            inputs.current[index] = element;
          }}
          className="adm-code__box"
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          aria-label={`Kod, ${index + 1}-raqam`}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          value={value[index] ?? ''}
          disabled={disabled}
          // `onChange` emas: React qiymat o'zgarmagan hodisani o'tkazib yuboradi (katakdagi «4» ustiga yana «4»)
          onInput={(event) => onInput(index, event.currentTarget)}
          onPaste={(event) => onPaste(index, event)}
          onKeyDown={(event) => onKeyDown(index, event)}
          onFocus={(event) => event.currentTarget.select()}
        />
      ))}
    </div>
  );
}
