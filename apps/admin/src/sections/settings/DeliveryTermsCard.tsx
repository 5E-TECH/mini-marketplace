import { Form, Segmented } from 'antd';
import type { EditorPendingInfo } from '@/components/editor';
import { SettingsCard } from './parts';
import { RichTextField } from './RichTextField';

export type TermsLang = 'uz' | 'ru';

const LANG_LABEL: Record<TermsLang, string> = { uz: 'oʻzbekcha', ru: 'ruscha' };

/**
 * «To'lov va yetkazish shartlari» umumiy matni (TC2): o'z matni yo'q mahsulotlarda chiqadi. UZ/RU — bitta joyda,
 * yozilmagan til uchun saytda o'zbekchasi ko'rinadi. Muharrir — `RichTextField` (ADM-06 kengaytirilgan muharriri).
 */
export function DeliveryTermsCard({
  lang,
  onLangChange,
  onPendingChange,
}: {
  lang: TermsLang;
  onLangChange(lang: TermsLang): void;
  /** Muharrirda rasm/video yuklanmoqda yoki nusxa tozalanmoqda — soni, til bo'yicha */
  onPendingChange?(field: string, count: number, info: EditorPendingInfo): void;
}) {
  return (
    <SettingsCard
      className="adm-st-card--editor"
      title="Toʻlov va yetkazish shartlari · umumiy matn"
      description="Barcha mahsulot sahifalarida chiqadi. Mahsulotda alohida matn yozilsa, oʻsha ishlatiladi."
    >
      <div className="adm-st-editor">
        <div className="adm-st-editor__bar">
          <span className="adm-st-editor__hint">Yozilmagan tilda saytda oʻzbekchasi chiqadi</span>
          <Segmented<TermsLang>
            size="small"
            aria-label="Matn tili"
            value={lang}
            onChange={onLangChange}
            options={[
              { value: 'uz', label: 'UZ' },
              { value: 'ru', label: 'RU' },
            ]}
          />
        </div>
        {(['uz', 'ru'] as const).map((item) => (
          <Form.Item key={item} name={['deliveryTerms', item]} hidden={lang !== item} className="adm-st-editor__field">
            <RichTextField
              lang={item}
              onPendingChange={(count, info) => onPendingChange?.(item, count, info)}
              label={`Toʻlov va yetkazish matni (${LANG_LABEL[item]})`}
              placeholder={
                item === 'uz'
                  ? 'Toʻlov: naqd yoki karta orqali, mahsulotni qabul qilganda. Yetkazib berish: …'
                  : 'Оплата: наличными или картой при получении. Доставка: …'
              }
            />
          </Form.Item>
        ))}
      </div>
    </SettingsCard>
  );
}
