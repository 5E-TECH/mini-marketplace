import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import type { MouseEvent } from 'react';

interface StepProps {
  ref(element: HTMLButtonElement | null): void;
  onClick(event: MouseEvent<HTMLElement>): void;
}

export interface SortStepsProps {
  /** Element nomi — «Yuqoriga: …» */
  label: string;
  index: number;
  count: number;
  disabled?: boolean;
  up: StepProps;
  down: StepProps;
}

/** Qatordagi ↑ ↓ — sudramasdan bir bosishda bir joyga (`useSortable().stepProps`) */
export function SortSteps({ label, index, count, disabled = false, up, down }: SortStepsProps) {
  return (
    <span className="adm-bnr-steps">
      <Button
        type="text"
        className="adm-bnr-step"
        icon={<ArrowUpOutlined />}
        aria-label={`Yuqoriga: ${label}`}
        title="Yuqoriga"
        disabled={disabled || index === 0}
        {...up}
      />
      <Button
        type="text"
        className="adm-bnr-step"
        icon={<ArrowDownOutlined />}
        aria-label={`Pastga: ${label}`}
        title="Pastga"
        disabled={disabled || index === count - 1}
        {...down}
      />
    </span>
  );
}
