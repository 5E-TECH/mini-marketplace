'use client';

import { useState } from 'react';
import { PhoneField } from '@/components/ui/PhoneField';
import { TextField } from '@/components/ui/TextField';
import { useT } from '@/i18n/provider';
import { phoneDigits, UZ_PHONE_DIGITS } from '@/lib/phone';

/** UI-kit «Maydonlar»: oddiy, fokus, xato va telefon niqobi — hammasi ishlaydi. */
export function FieldsDemo() {
  const t = useT();
  const [name, setName] = useState('Dilnoza');
  const [phone, setPhone] = useState(phoneDigits('9012'));
  const [touched, setTouched] = useState(true);
  const phoneError = touched && phone.length < UZ_PHONE_DIGITS ? t('form.phoneIncomplete') : null;

  return (
    <div className="grid gap-6 md:grid-cols-3">
      <TextField label={t('uiKit.fieldDefault')} placeholder={t('form.namePlaceholder')} autoComplete="off" />
      {/* Maketdagidek doim fokus ko'rinishida (2 px to'q yashil chegara) — solishtirish uchun */}
      <TextField
        label={t('uiKit.fieldFocus')}
        value={name}
        onChange={(event) => setName(event.target.value)}
        className="[&>input]:border-brand [&>input]:ring-1 [&>input]:ring-brand [&>input]:ring-inset"
      />
      <PhoneField
        label={t('uiKit.fieldError')}
        value={phone}
        onChange={(digits) => {
          setPhone(digits);
          setTouched(false);
        }}
        onBlur={() => setTouched(true)}
        error={phoneError}
      />
      <TextField label={t('form.name')} error={t('form.nameRequired')} />
      <TextField label={t('form.address')} placeholder={t('form.addressPlaceholder')} />
    </div>
  );
}
