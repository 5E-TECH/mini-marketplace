import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { PhoneField } from './PhoneField';

function Controlled({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <PhoneField label="Telefon" value={value} onChange={setValue} />
      <output data-testid="digits">{value}</output>
    </>
  );
}

const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

/** Brauzerdagidek: matn o'zgaradi, kursor `caret` da, keyin `input` hodisasi (inputType bilan). */
async function edit(input: HTMLInputElement, raw: string, caret: number, inputType: string) {
  await act(async () => {
    valueSetter?.call(input, raw);
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
  });
}

const setup = (initial: string) => {
  render(<Controlled initial={initial} />);
  const input = screen.getByLabelText('Telefon') as HTMLInputElement;
  input.focus();
  return { input, digits: () => screen.getByTestId('digits').textContent };
};

describe('PhoneField', () => {
  it("o'rtaga raqam qo'shilsa kursor shu raqamdan keyin qoladi (oxirga sakramaydi)", async () => {
    const { input, digits } = setup('9012345');
    expect(input.value).toBe('90 123 45');
    // «90 1|23 45» ga 7 yozildi
    await edit(input, '90 1723 45', 5, 'insertText');
    expect(digits()).toBe('90172345');
    expect(input.value).toBe('90 172 34 5');
    expect(input.selectionStart).toBe(5);
  });

  it("bo'shliqdan keyin Backspace undan oldingi raqamni o'chiradi", async () => {
    const { input, digits } = setup('90172345');
    // «90 |172 34 5» — Backspace bo'shliqni o'chirdi
    await edit(input, '90172 34 5', 2, 'deleteContentBackward');
    expect(digits()).toBe('9172345');
    expect(input.value).toBe('91 723 45');
    expect(input.selectionStart).toBe(1);
  });

  it("bo'shliq oldida Delete keyingi raqamni o'chiradi", async () => {
    const { input, digits } = setup('90172345');
    // «90| 172 34 5» — Delete bo'shliqni o'chirdi
    await edit(input, '90172 34 5', 2, 'deleteContentForward');
    expect(digits()).toBe('9072345');
    expect(input.value).toBe('90 723 45');
    expect(input.selectionStart).toBe(2);
  });

  it('+998 bilan joylashtirilgan raqam — mamlakat kodi olib tashlanadi, kursor oxirida', async () => {
    const { input, digits } = setup('');
    await edit(input, '+998 90 123 45 67', 17, 'insertFromPaste');
    expect(digits()).toBe('901234567');
    expect(input.value).toBe('90 123 45 67');
    expect(input.selectionStart).toBe(input.value.length);
  });

  it("harf yozilsa qiymat o'zgarmaydi, kursor joyida qoladi", async () => {
    const { input, digits } = setup('901234');
    // «90 1|23 4» ga «a»
    await edit(input, '90 1a23 4', 5, 'insertText');
    expect(digits()).toBe('901234');
    expect(input.value).toBe('90 123 4');
    expect(input.selectionStart).toBe(4);
  });
});
