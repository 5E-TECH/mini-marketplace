import { LocalizedField, MoneyField, SettingsCard } from './parts';

const NEGOTIATED = 'Menejer bilan kelishiladi';

/** Yetkazib berish narxlari (TC3): savat va «Yetkazib berish va toʻlov» sahifasi shu yerdan */
export function DeliveryCard() {
  return (
    <SettingsCard
      title="Yetkazib berish narxlari"
      description={`«Yetkazib berish va toʻlov» sahifasidagi jadval va savatdagi eslatma shu yerdan olinadi. Narx boʻsh qolsa, saytda «${NEGOTIATED}» chiqadi.`}
    >
      <div className="adm-st-grid adm-st-grid--prices">
        <MoneyField name={['delivery', 'tashkentCity']} label="Toshkent shahri, soʻm" placeholder={NEGOTIATED} />
        <MoneyField name={['delivery', 'tashkentRegion']} label="Toshkent viloyati, soʻm" placeholder={NEGOTIATED} />
        <MoneyField name={['delivery', 'otherRegions']} label="Boshqa viloyatlar, soʻm" placeholder={NEGOTIATED} />
      </div>
      <div className="adm-st-grid adm-st-grid--two">
        <MoneyField
          name={['delivery', 'freeFrom']}
          label="Bepul yetkazish, soʻmdan yuqori"
          placeholder="Bepul yetkazish yoʻq"
          extra="Shu summadan yuqori buyurtmada kuryer bepul"
        />
        <LocalizedField
          name={['delivery', 'pickupAddress']}
          label="Olib ketish manzili"
          uzMessage="Olib ketish manzilini kiriting"
          maxLength={300}
          placeholderUz="Boʻsh — doʻkon manzili"
          placeholderRu="Адрес самовывоза"
        />
      </div>
    </SettingsCard>
  );
}
