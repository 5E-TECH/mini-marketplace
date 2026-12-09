import { Button, Drawer, Form, Input, Modal } from 'antd';
import { useEffect, useRef, type ReactNode } from 'react';
import { CANCEL_REASON_MAX, CANCEL_REASON_MIN, type OrderDetails, type OrderStatus } from '@/api/orders';
import type { FieldError } from '@/api/types';
import { formatMoney, formatNumber, NEXT_ACTION_LABEL, NEXT_ACTION_QUESTION, singleLine } from './format';

/**
 * Tasodifiy bosishdan himoya: oyna (yoki tafsilot) ochilgandan keyin shuncha vaqt ichidagi bosish hisobga olinmaydi —
 * kartani bosgan barmoq ikkinchi marta tegib ketsa ham tugma ishlamaydi («ghost tap»).
 */
export const TAP_GUARD_MS = 600;

/** `open` bo'lgandan beri `TAP_GUARD_MS` o'tdimi */
export function useTapGuard(open: boolean): () => boolean {
  /** Qachondan beri ochiq; 0 — hali chizilmagan */
  const since = useRef(0);
  useEffect(() => {
    if (open) since.current = performance.now();
  }, [open]);
  return () => since.current > 0 && performance.now() - since.current >= TAP_GUARD_MS;
}

/** Bekor qilishda tanlanadigan tayyor sabablar (yozish ham mumkin) */
export const CANCEL_REASONS = [
  'Mijoz bekor qildi',
  'Mijoz javob bermadi',
  'Mahsulot qolmagan',
  'Takroriy buyurtma',
] as const;

/**
 * Tasdiqlangan (yoki yuborilgan) buyurtmada qoldiqdan ayrilgan jami dona — bekor qilinsa shuncha qaytadi.
 * O'chirilgan mahsulot (`productId: null`) hisobga olinmaydi: API uning qoldig'ini qaytarmaydi.
 */
export const deductedUnits = (order: OrderDetails) =>
  order.items.reduce((sum, item) => (item.productId === null ? sum : sum + item.stockDeducted), 0);

function Sheet({
  mobile,
  open,
  title,
  onClose,
  onAfterClose,
  footer,
  children,
}: {
  mobile: boolean;
  open: boolean;
  title: string;
  onClose(): void;
  /** Yopilish animatsiyasidan keyin (fokus ochgan tugmaga qaytmagan bo'lsa — joyiga qo'yish uchun) */
  onAfterClose?(): void;
  footer: ReactNode;
  children: ReactNode;
}) {
  if (mobile) {
    return (
      <Drawer
        open={open}
        placement="bottom"
        size="auto"
        title={title}
        onClose={onClose}
        rootClassName="adm-od-sheet"
        closable={{ placement: 'end', 'aria-label': 'Yopish' }}
        footer={footer}
        afterOpenChange={(visible) => {
          if (!visible) onAfterClose?.();
        }}
      >
        {children}
      </Drawer>
    );
  }
  return (
    <Modal
      open={open}
      title={title}
      onCancel={onClose}
      footer={footer}
      rootClassName="adm-od-modal"
      closable={{ 'aria-label': 'Yopish' }}
      width={480}
      afterClose={onAfterClose}
    >
      {children}
    </Modal>
  );
}

interface CancelDialogProps {
  order: OrderDetails;
  open: boolean;
  mobile: boolean;
  saving: boolean;
  /** Server maydon xatolarini qaytaradi (masalan sabab qisqa) yoki `null` */
  onSubmit(reason: string): Promise<FieldError[] | null>;
  onClose(): void;
  onAfterClose?(): void;
}

/** «Bekor qilish» — sabab so'raladi (TC4); qoldiq ayrilgan bo'lsa, qaytishi oldindan aytiladi */
export function CancelDialog({ order, open, mobile, saving, onSubmit, onClose, onAfterClose }: CancelDialogProps) {
  const [form] = Form.useForm<{ reason: string }>();
  const units = deductedUnits(order);
  const guard = useTapGuard(open);

  useEffect(() => {
    if (open) form.resetFields();
  }, [open, form]);

  const submit = async () => {
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    const fields = await onSubmit(singleLine(values.reason).trim());
    const reasonError = fields?.find((field) => field.field === 'cancelReason');
    if (reasonError) form.setFields([{ name: 'reason', errors: [reasonError.message] }]);
  };

  return (
    <Sheet
      mobile={mobile}
      open={open}
      title={`#${order.number} buyurtmani bekor qilish`}
      onClose={onClose}
      onAfterClose={onAfterClose}
      footer={
        <div className="adm-od-dialog-actions">
          <Button onClick={onClose} disabled={saving}>
            Ortga
          </Button>
          <Button
            danger
            type="primary"
            loading={saving}
            onClick={() => {
              if (guard()) void submit();
            }}
          >
            Bekor qilish
          </Button>
        </div>
      }
    >
      <p className="adm-od-dialog-text">
        {units > 0
          ? `Tasdiqlashda qoldiqdan ${formatNumber(units)} dona ayrilgan — bekor qilinsa omborga qaytadi.`
          : 'Qoldiq hali ayrilmagan — u oʻzgarmaydi.'}{' '}
        Bekor qilingan buyurtmani qayta ochib boʻlmaydi.
      </p>
      <Form form={form} layout="vertical" requiredMark={false} onFinish={() => void submit()}>
        <Form.Item
          name="reason"
          label="Sabab"
          rules={[
            { required: true, whitespace: true, message: 'Bekor qilish sababini yozing' },
            { min: CANCEL_REASON_MIN, message: `Kamida ${CANCEL_REASON_MIN} belgi` },
            { max: CANCEL_REASON_MAX, message: `Koʻpi bilan ${CANCEL_REASON_MAX} belgi` },
          ]}
          extra="Sabab tarixda saqlanadi, mijozga koʻrinmaydi"
        >
          <Input.TextArea
            autoSize={{ minRows: 2, maxRows: 6 }}
            maxLength={CANCEL_REASON_MAX}
            placeholder="Masalan: mijoz boshqa rang soʻradi"
          />
        </Form.Item>
        <div className="adm-od-chips" role="group" aria-label="Tayyor sabablar">
          {CANCEL_REASONS.map((reason) => (
            <button
              key={reason}
              type="button"
              className="adm-od-chip"
              onClick={() => form.setFields([{ name: 'reason', value: reason, errors: [] }])}
            >
              {reason}
            </button>
          ))}
        </div>
      </Form>
    </Sheet>
  );
}

interface ConfirmSheetProps {
  order: OrderDetails;
  open: boolean;
  /** Keyingi holat (Tasdiqlandi / Yuborildi / Yetkazildi); yopilganda ham saqlanadi — animatsiyada matn o'zgarmasin */
  next: OrderStatus | null;
  mobile: boolean;
  saving: boolean;
  onConfirm(): void;
  onClose(): void;
  onAfterClose?(): void;
}

const IMPACT: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: 'Mahsulotlar qoldigʻidan ayriladi.',
  SHIPPED: 'Buyurtma kuryerga (pochtaga) topshirilgan deb belgilanadi.',
  DELIVERED: 'Buyurtma yopiladi — keyin holatini oʻzgartirib boʻlmaydi.',
};

/** Telefondagi pastki tugma: ikkinchi tasdiq (tasodifiy bosishdan himoya) */
export function ConfirmSheet({
  order,
  open,
  next,
  mobile,
  saving,
  onConfirm,
  onClose,
  onAfterClose,
}: ConfirmSheetProps) {
  const guard = useTapGuard(open);
  return (
    <Sheet
      mobile={mobile}
      open={open}
      title={(next && NEXT_ACTION_QUESTION[next]) ?? ''}
      onClose={onClose}
      onAfterClose={onAfterClose}
      footer={
        <div className="adm-od-dialog-actions">
          <Button onClick={onClose} disabled={saving}>
            Yoʻq
          </Button>
          <Button
            type="primary"
            loading={saving}
            onClick={() => {
              if (guard()) onConfirm();
            }}
          >
            {next ? `Ha, ${(NEXT_ACTION_LABEL[next] ?? '').toLowerCase()}` : 'Ha'}
          </Button>
        </div>
      }
    >
      <p className="adm-od-dialog-text">
        <strong>#{order.number}</strong> · {order.customerName} · {formatMoney(order.total)}
      </p>
      {next && IMPACT[next] ? <p className="adm-od-dialog-text adm-muted">{IMPACT[next]}</p> : null}
    </Sheet>
  );
}
