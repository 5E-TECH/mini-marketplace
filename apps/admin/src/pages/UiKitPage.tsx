import { Button, Form, Input, Tag, type TableColumnsType } from 'antd';
import { PageHeader } from '@/components/PageHeader';
import { ResponsiveTable } from '@/components/ResponsiveTable';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';

interface DemoRow {
  id: number;
  customer: string;
  phone: string;
  total: string;
  status: string;
}

const rows: DemoRow[] = [
  { id: 1042, customer: 'Dilnoza Karimova', phone: '+998 90 123 45 67', total: '468 000 soʻm', status: 'Yangi' },
  { id: 1041, customer: 'Aziz Rahimov', phone: '+998 93 765 43 21', total: '1 250 000 soʻm', status: 'Tasdiqlandi' },
  { id: 1040, customer: 'Malika Yusupova', phone: '+998 97 111 22 33', total: '189 000 soʻm', status: 'Yuborildi' },
];

const columns: TableColumnsType<DemoRow> = [
  { title: '№', dataIndex: 'id', width: 80 },
  { title: 'Mijoz', dataIndex: 'customer' },
  { title: 'Telefon', dataIndex: 'phone' },
  { title: 'Jami', dataIndex: 'total', align: 'right' },
  { title: 'Holat', dataIndex: 'status', render: (status: string) => <Tag>{status}</Tag> },
];

function UnsavedFormDemo() {
  const [form] = Form.useForm<{ name: string }>();
  const name = Form.useWatch('name', form);
  useUnsavedChangesGuard(Boolean(name));
  return (
    <Form form={form} layout="vertical" className="adm-card" onFinish={() => form.resetFields()}>
      <h2 className="adm-card-title">Saqlanmagan forma</h2>
      <p className="adm-muted">Maydonga yozib, menyudan boshqa boʻlimga oʻting yoki sahifani yangilang.</p>
      <Form.Item label="Nomi" name="name">
        <Input />
      </Form.Item>
      <Button type="primary" htmlType="submit">
        Saqlash
      </Button>
    </Form>
  );
}

/** Ichki sahifa: umumiy komponentlar namunasi (keyingi kartalar uchun). Menyuda yo'q — /ui-kit. */
export default function UiKitPage() {
  return (
    <>
      <PageHeader
        title="Komponentlar"
        description="Umumiy qismlar: sarlavha, jadval (telefonda karta) va saqlanmagan forma"
        actions={<Button type="primary">Asosiy amal</Button>}
      />
      <section className="adm-card">
        <h2 className="adm-card-title">Jadval</h2>
        <ResponsiveTable<DemoRow>
          rowKey="id"
          columns={columns}
          dataSource={rows}
          pagination={false}
          renderCard={(row) => (
            <div className="adm-demo-card">
              <strong>
                №{row.id} · {row.customer}
              </strong>
              <span className="adm-muted">{row.phone}</span>
              <span>
                {row.total} <Tag>{row.status}</Tag>
              </span>
            </div>
          )}
        />
      </section>
      <UnsavedFormDemo />
    </>
  );
}
