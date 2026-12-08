import { Alert, App, Modal, Select } from 'antd';
import { useId, useRef, useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { CategoryErrorCode, deleteCategory, type AdminCategory } from '@/api/categories';
import { flatten } from './tree';

interface Moving {
  node: AdminCategory;
  count: number;
  resolve(deleted: boolean): void;
}

const childrenText = (count: number) =>
  `Ichida ${count} ta kategoriya bor. Avval ularni oʻchiring yoki boshqa otaga koʻchiring.`;

/**
 * Kategoriyani o'chirish (karta TC4, «Band kategoriya himoyalangan»):
 * - ichida kategoriya bor — o'chirilmaydi, nima qilish kerakligi aytiladi;
 * - mahsulotlari bor — ularni qaysi kategoriyaga ko'chirish so'raladi, keyin o'chiriladi;
 * - bo'sh — tasdiqlab o'chiriladi.
 * `remove(node)` — `true`, agar o'chirildi.
 */
export function useDeleteCategory(tree: AdminCategory[]) {
  const { modal, message } = App.useApp();
  const [moving, setMoving] = useState<Moving | null>(null);

  const refuseChildren = (node: AdminCategory, count: number) => {
    modal.warning({
      title: `«${node.nameUz}» ni oʻchirib boʻlmaydi`,
      content: childrenText(count),
      okText: 'Tushunarli',
    });
  };

  const remove = (node: AdminCategory) =>
    new Promise<boolean>((resolve) => {
      if (node.children.length > 0) {
        refuseChildren(node, node.children.length);
        resolve(false);
        return;
      }
      if (node.productCount > 0) {
        setMoving({ node, count: node.productCount, resolve });
        return;
      }
      modal.confirm({
        title: `«${node.nameUz}» oʻchirilsinmi?`,
        content: 'Kategoriya saytdan ham oʻchadi. Bu amalni ortga qaytarib boʻlmaydi.',
        okText: 'Oʻchirish',
        okButtonProps: { danger: true },
        cancelText: 'Bekor qilish',
        focusable: { autoFocusButton: 'cancel' },
        onCancel: () => resolve(false),
        onOk: async () => {
          try {
            await deleteCategory(node.id);
            message.success(`«${node.nameUz}» oʻchirildi`);
            resolve(true);
          } catch (error) {
            // Orada mahsulot yoki ichki kategoriya qo'shilgan bo'lishi mumkin
            if (error instanceof ApiError && error.code === CategoryErrorCode.NotEmpty) {
              const count = Number(error.details.productCount) || node.productCount || 1;
              setMoving({ node, count, resolve });
              return;
            }
            if (error instanceof ApiError && error.code === CategoryErrorCode.HasChildren) {
              refuseChildren(node, Number(error.details.childCount) || 1);
            } else {
              message.error(errorMessage(error));
            }
            resolve(false);
          }
        },
      });
    });

  const dialog = moving ? (
    <MoveProductsDialog
      key={moving.node.id}
      tree={tree}
      moving={moving}
      onDone={(deleted) => {
        moving.resolve(deleted);
        setMoving(null);
      }}
    />
  ) : null;

  return { remove, dialog };
}

interface MoveProductsDialogProps {
  tree: AdminCategory[];
  moving: Moving;
  onDone(deleted: boolean): void;
}

/** «Mahsulotlari bor kategoriya»: mahsulotlarni boshqa kategoriyaga ko'chirib o'chirish */
function MoveProductsDialog({ tree, moving, onDone }: MoveProductsDialogProps) {
  const { message } = App.useApp();
  const { node, count } = moving;
  const selectId = useId();
  const [target, setTarget] = useState<number | undefined>(node.parentId ?? undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const deleted = useRef(false);

  const options = tree
    .filter((root) => root.id !== node.id)
    .map((root) => ({
      label: root.nameUz,
      title: root.nameUz,
      options: [root, ...root.children.filter((child) => child.id !== node.id)].map((item) => ({
        value: item.id,
        label: item.parentId === null ? `${item.nameUz} (oʻzi)` : item.nameUz,
      })),
    }));
  const targetName = (id: number) => flatten(tree).find((item) => item.id === id)?.nameUz ?? '';

  const submit = async () => {
    if (target === undefined) {
      setError('Mahsulotlar koʻchiriladigan kategoriyani tanlang');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteCategory(node.id, target);
      deleted.current = true;
      message.success(`«${node.nameUz}» oʻchirildi, ${count} ta mahsulot «${targetName(target)}» ga koʻchirildi`);
      setOpen(false);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === CategoryErrorCode.HasChildren) {
        setError(childrenText(Number(failure.details.childCount) || 1));
      } else {
        setError(failure instanceof ApiError ? (failure.fields[0]?.message ?? failure.message) : errorMessage(failure));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={`«${node.nameUz}» ni oʻchirish`}
      okText="Koʻchirib, oʻchirish"
      okButtonProps={{ danger: true, loading: saving }}
      cancelText="Bekor qilish"
      cancelButtonProps={{ disabled: saving }}
      onOk={submit}
      onCancel={() => !saving && setOpen(false)}
      afterClose={() => onDone(deleted.current)}
      mask={{ closable: !saving }}
      destroyOnHidden
      rootClassName="adm-cat-dialog"
    >
      <div className="adm-cat-move">
        <Alert
          type="warning"
          showIcon
          title={`Kategoriyada ${count} ta mahsulot bor`}
          description="Oʻchirishdan oldin ular boshqa kategoriyaga koʻchiriladi. Mahsulotlar saytda yangi kategoriyada chiqadi."
        />
        <label htmlFor={selectId} className="adm-cat-move__label">
          Mahsulotlar qaysi kategoriyaga koʻchirilsin?
        </label>
        <Select
          id={selectId}
          value={target}
          onChange={(value: number) => {
            setTarget(value);
            setError(null);
          }}
          options={options}
          placeholder="Kategoriyani tanlang"
          showSearch={{ optionFilterProp: 'label' }}
          status={error ? 'error' : undefined}
          style={{ width: '100%' }}
        />
        {error ? (
          <div role="alert" className="adm-cat-error">
            {error}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
