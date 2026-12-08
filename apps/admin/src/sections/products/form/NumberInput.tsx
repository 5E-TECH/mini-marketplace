import { Input, type InputProps } from 'antd';
import { groupDigits, parseNumberInput, type NumberValue } from './values';

interface NumberInputProps extends Omit<InputProps, 'value' | 'onChange' | 'type'> {
  value?: NumberValue;
  onChange?(value: NumberValue): void;
}

/**
 * Narx, tannarx, qoldiq: oddiy matn maydoni (raqamli klaviatura). To'g'ri son «239 000» bo'lib ko'rinadi;
 * harf, minus yoki kasr yozilsa — matn o'zicha qoladi va maydon ostida xabar chiqadi (InputNumber esa yozilganini
 * jimgina o'chirib yuborardi). Qiymat: son, `null` (bo'sh) yoki noto'g'ri matn.
 */
export function NumberInput({ value, onChange, ...props }: NumberInputProps) {
  const text = typeof value === 'number' ? groupDigits(value) : (value ?? '');
  return (
    <Input
      {...props}
      inputMode="numeric"
      autoComplete="off"
      value={text}
      onChange={(event) => onChange?.(parseNumberInput(event.target.value))}
    />
  );
}
