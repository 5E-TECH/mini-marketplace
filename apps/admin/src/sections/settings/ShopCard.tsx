import { Form, Input } from 'antd';
import { LocalizedField, SettingsCard, trimValue } from './parts';
import { MESSAGES, PATTERNS, validHttpsUrl, validPhone } from './settings-form';

const optionalHttps = (_rule: unknown, value: string | undefined) =>
  !(value ?? '').trim() || validHttpsUrl((value ?? '').trim())
    ? Promise.resolve()
    : Promise.reject(new Error(MESSAGES.httpsUrl));

/** Do'kon ma'lumotlari — sayt sarlavhasi, footer va «Aloqa» sahifasi shu yerdan (TC1) */
export function ShopCard({ hasAddress, hasPhone }: { hasAddress: boolean; hasPhone: boolean }) {
  return (
    <SettingsCard title="Doʻkon maʼlumotlari" description="Saytning footer va «Aloqa» sahifasida chiqadi.">
      <div className="adm-st-grid">
        <Form.Item
          name={['shop', 'name']}
          label="Doʻkon nomi"
          rules={[
            { required: true, whitespace: true, message: 'Doʻkon nomini kiriting' },
            { max: 100, message: 'Koʻpi bilan 100 belgi' },
          ]}
        >
          <Input autoComplete="organization" />
        </Form.Item>
        <Form.Item
          name={['shop', 'phone']}
          label="Telefon"
          rules={[
            { required: hasPhone, whitespace: true, message: 'Telefon raqamini kiriting' },
            {
              validator: (_rule, value: string | undefined) =>
                !(value ?? '').trim() || validPhone((value ?? '').trim())
                  ? Promise.resolve()
                  : Promise.reject(new Error(MESSAGES.phone)),
            },
          ]}
        >
          <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="+998 71 200 00 00" />
        </Form.Item>
        <Form.Item
          name={['shop', 'instagram']}
          normalize={trimValue}
          label="Instagram"
          rules={[{ pattern: PATTERNS.instagram, message: MESSAGES.instagram }]}
        >
          <Input placeholder="@tarvuz.market" autoCapitalize="off" spellCheck={false} />
        </Form.Item>
        <Form.Item
          name={['shop', 'telegram']}
          normalize={trimValue}
          label="Telegram"
          rules={[{ pattern: PATTERNS.telegram, message: MESSAGES.telegram }]}
        >
          <Input placeholder="@tarvuz_market" autoCapitalize="off" spellCheck={false} />
        </Form.Item>
        <Form.Item name={['shop', 'facebook']} label="Facebook" rules={[{ validator: optionalHttps }]}>
          <Input type="url" inputMode="url" placeholder="https://facebook.com/…" spellCheck={false} />
        </Form.Item>
        <Form.Item name={['shop', 'youtube']} label="YouTube" rules={[{ validator: optionalHttps }]}>
          <Input type="url" inputMode="url" placeholder="https://youtube.com/@…" spellCheck={false} />
        </Form.Item>
        <Form.Item name={['shop', 'tiktok']} label="TikTok" rules={[{ validator: optionalHttps }]}>
          <Input type="url" inputMode="url" placeholder="https://tiktok.com/@…" spellCheck={false} />
        </Form.Item>
      </div>
      <LocalizedField
        name={['shop', 'address']}
        label="Manzil"
        // Saqlangan manzilni o'chirib bo'lmaydi (API: uz majburiy)
        requiredUz={hasAddress}
        uzMessage="Manzilni kiriting"
        maxLength={300}
        placeholderUz="Toshkent sh., …"
        placeholderRu="Ташкент, …"
      />
      <LocalizedField
        name={['shop', 'workingHours']}
        label="Ish vaqti"
        uzMessage="Ish vaqtini kiriting"
        maxLength={100}
        placeholderUz="Har kuni 9:00–21:00"
        placeholderRu="Ежедневно 9:00–21:00"
      />
    </SettingsCard>
  );
}
