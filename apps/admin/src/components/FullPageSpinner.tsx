import { Spin } from 'antd';

export function FullPageSpinner({ label = 'Yuklanmoqda…' }: { label?: string }) {
  return (
    <div className="adm-fullpage" role="status" aria-live="polite">
      <Spin size="large" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
