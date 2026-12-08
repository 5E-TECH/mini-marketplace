import { Checkbox, Form } from 'antd';
import { SettingsCard } from './parts';

/** Tillar: o'zbekcha — asosiy (o'chirilmaydi), ruscha — yoqiladi/o'chiriladi (saytdagi til almashtirgich) */
export function LanguagesCard() {
  const ruEnabled = Form.useWatch(['languages', 'ruEnabled']) as boolean | undefined;
  return (
    <SettingsCard title="Tillar">
      <div className="adm-st-checks">
        <div className="adm-st-check adm-st-check--static">
          <Checkbox checked disabled>
            Oʻzbekcha <span className="adm-st-muted">· asosiy</span>
          </Checkbox>
        </div>
        <Form.Item
          name={['languages', 'ruEnabled']}
          valuePropName="checked"
          className="adm-st-check"
          extra={ruEnabled === false ? 'Saytda faqat oʻzbekcha qoladi, til almashtirgich yashiriladi' : undefined}
        >
          <Checkbox>
            <span lang="ru">Русский</span>
          </Checkbox>
        </Form.Item>
      </div>
    </SettingsCard>
  );
}
