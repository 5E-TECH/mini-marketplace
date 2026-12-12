import { Alert, App, Button, Drawer, Empty, Modal, Radio, Spin, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { TEMPLATE_IN_USE, templatesApi, type TemplateSummary } from '../editor-api';
import { EditIcon, PlusIcon, TrashIcon } from '../icons';
import { templatesStore, useTemplates } from './store';

interface TemplatesDrawerProps {
  open: boolean;
  /** Umumiy bloklar qo'yiladimi (mahsulot tavsifi); boshqa joyda umumiy blok matni oddiy matn bo'lib qo'yiladi */
  sharedBlocks: boolean;
  onClose(): void;
  onInsert(template: TemplateSummary): void;
  onCreate(): void;
  onEdit(id: number): void;
}

/** Shablonlar ro'yxati: qo'yish, tahrirlash, o'chirish, yangisini saqlash (TC8) */
export function TemplatesDrawer({ open, sharedBlocks, onClose, onInsert, onCreate, onEdit }: TemplatesDrawerProps) {
  const { message } = App.useApp();
  const { items, loading, error } = useTemplates();
  const [removing, setRemoving] = useState<TemplateSummary | null>(null);
  const narrow = useMediaQuery('(max-width: 480px)');

  // Har ochilganda yangilanadi: umumiy blok soni («N ta mahsulotda») boshqa mahsulot saqlanganda o'zgaradi.
  // Eski ro'yxat yangisi kelguncha ko'rinib turadi
  useEffect(() => {
    if (!open) return;
    if (templatesStore.get().items) templatesStore.refresh();
    else templatesStore.load();
  }, [open]);

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        title="Shablonlar"
        placement="right"
        size={narrow ? '100%' : 420}
        className="adm-re-templates"
        extra={
          <Button icon={<PlusIcon size={16} />} onClick={onCreate}>
            Yangi
          </Button>
        }
      >
        <p className="adm-re-templates__intro">
          Oddiy shablon matni nusxa boʻlib qoʻyiladi. <strong>Umumiy blok</strong> esa bir butun qoʻyiladi va
          tahrirlansa hamma mahsulotda yangilanadi.
        </p>
        {error && !items ? (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              <Button size="small" onClick={() => templatesStore.load(true)}>
                Qayta urinish
              </Button>
            }
          />
        ) : !items ? (
          <div className="adm-re-center">
            <Spin />
          </div>
        ) : items.length === 0 ? (
          <Empty
            description="Hali shablon yoʻq. «Yangi» — muharrirda belgilangan qism (belgilanmagan boʻlsa — butun matn) shablon boʻladi"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : (
          <ul className="adm-re-templates__list" aria-busy={loading}>
            {items.map((template) => (
              <li key={template.id} className="adm-re-templates__item">
                <div className="adm-re-templates__head">
                  <strong>{template.name}</strong>
                  {template.isShared ? (
                    <Tag color="green">
                      Umumiy blok{template.usageCount ? ` · ${template.usageCount} ta mahsulotda` : ''}
                    </Tag>
                  ) : (
                    <Tag>Shablon</Tag>
                  )}
                </div>
                {template.preview && <p className="adm-re-templates__preview">{template.preview}</p>}
                <div className="adm-re-templates__actions">
                  <Button type="primary" size="small" onClick={() => onInsert(template)}>
                    Qoʻyish
                  </Button>
                  <Button size="small" icon={<EditIcon size={14} />} onClick={() => onEdit(template.id)}>
                    Tahrirlash
                  </Button>
                  <Button
                    size="small"
                    danger
                    type="text"
                    aria-label={`«${template.name}» shablonini oʻchirish`}
                    icon={<TrashIcon size={14} />}
                    onClick={() => setRemoving(template)}
                  />
                </div>
                {template.isShared && !sharedBlocks && (
                  <span className="adm-re-templates__note">Bu yerda oddiy matn boʻlib qoʻyiladi</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Drawer>
      {removing && (
        <RemoveTemplateDialog
          template={removing}
          onClose={() => setRemoving(null)}
          onRemoved={(content) => {
            templatesStore.emit({ type: 'removed', id: removing.id, content });
            message.success(`«${removing.name}» oʻchirildi`);
            setRemoving(null);
          }}
        />
      )}
    </>
  );
}

/**
 * O'chirish: umumiy blok mahsulotlarda bo'lsa — nima qilish so'raladi (matn qolsin yoki olib tashlansin).
 * API 409 qaytarsa (shu orada boshqa admin qo'ygan) — xuddi shu tanlov ko'rsatiladi.
 */
function RemoveTemplateDialog({
  template,
  onClose,
  onRemoved,
}: {
  template: TemplateSummary;
  onClose(): void;
  onRemoved(content: 'keep' | 'remove'): void;
}) {
  const [usage, setUsage] = useState(template.isShared ? (template.usageCount ?? 0) : 0);
  const [content, setContent] = useState<'keep' | 'remove'>('keep');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await templatesApi.remove(template.id, usage > 0 ? { confirm: true, content } : {});
      onRemoved(content);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === TEMPLATE_IN_USE) {
        setUsage(Number(failure.details.usageCount) || 1);
      } else {
        setError(errorMessage(failure));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={`«${template.name}» oʻchirilsinmi?`}
      onCancel={onClose}
      onOk={() => void remove()}
      okText="Oʻchirish"
      okButtonProps={{ danger: true, loading: busy }}
      cancelText="Bekor qilish"
      destroyOnHidden
    >
      {usage > 0 ? (
        <>
          <p>Bu umumiy blok {usage} ta mahsulotda turibdi. Mahsulotlarda nima boʻlsin?</p>
          <Radio.Group
            className="adm-re-remove-choice"
            value={content}
            onChange={(event) => setContent(event.target.value as 'keep' | 'remove')}
            options={[
              { value: 'keep', label: 'Matn qolsin (oddiy matnga aylanadi, keyin alohida tahrirlanadi)' },
              { value: 'remove', label: 'Mahsulotlardan ham olib tashlansin' },
            ]}
          />
        </>
      ) : (
        <p>Shablon oʻchiriladi. Avval qoʻyilgan matnlar mahsulotlarda qoladi.</p>
      )}
      {error && <Alert type="error" showIcon title={error} />}
    </Modal>
  );
}
