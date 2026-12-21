import { Form, Input } from 'antd';
import { SettingsCard } from './parts';

/** API chegaralari (apps/api/src/settings/settings.schemas.ts `seoSchema`) */
const TITLE_MAX = 200;
const DESCRIPTION_MAX = 500;
const max = (limit: number) => ({ max: limit, message: `Koʻpi bilan ${limit} belgi` });
const TITLE_EXTRA = 'Boʻsh boʻlsa — «Tarvuz market — onlayn doʻkon»';
const DESCRIPTION_EXTRA = 'Boʻsh boʻlsa — standart tavsif';
/** API: ruschasi bo'sh bo'lsa rus saytida o'zbekchasi chiqadi */
const TITLE_EXTRA_RU = 'Boʻsh boʻlsa — oʻzbekchasi, u ham boʻsh boʻlsa — standart sarlavha';
const DESCRIPTION_EXTRA_RU = 'Boʻsh boʻlsa — oʻzbekchasi, u ham boʻsh boʻlsa — standart tavsif';

/** Bosh sahifaning Google'dagi sarlavhasi va tavsifi (API `seo` bo'limi): bo'sh — saytdagi standart matn */
export function SeoCard() {
  return (
    <SettingsCard title="Bosh sahifa: Googleʼdagi koʻrinishi">
      <div className="adm-st-grid adm-st-grid--two">
        <Form.Item name={['seo', 'seoTitleUz']} label="Sarlavha (UZ)" extra={TITLE_EXTRA} rules={[max(TITLE_MAX)]}>
          <Input maxLength={TITLE_MAX} autoComplete="off" />
        </Form.Item>
        <Form.Item name={['seo', 'seoTitleRu']} label="Sarlavha (RU)" extra={TITLE_EXTRA_RU} rules={[max(TITLE_MAX)]}>
          <Input maxLength={TITLE_MAX} lang="ru" autoComplete="off" />
        </Form.Item>
        <Form.Item
          name={['seo', 'seoDescriptionUz']}
          label="Tavsif (UZ)"
          extra={DESCRIPTION_EXTRA}
          rules={[max(DESCRIPTION_MAX)]}
        >
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} maxLength={DESCRIPTION_MAX} />
        </Form.Item>
        <Form.Item
          name={['seo', 'seoDescriptionRu']}
          label="Tavsif (RU)"
          extra={DESCRIPTION_EXTRA_RU}
          rules={[max(DESCRIPTION_MAX)]}
        >
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} maxLength={DESCRIPTION_MAX} lang="ru" />
        </Form.Item>
      </div>
    </SettingsCard>
  );
}
