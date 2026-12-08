import { BANNER_STATE_LABELS, type BannerState } from '@/api/banners';

/** Holat belgisi (maket: Faol — yashil, Rejalashtirilgan — ko'k, Tugagan/O'chirilgan — kulrang) */
export function StateBadge({ state }: { state: BannerState }) {
  return <span className={`adm-bnr-state adm-bnr-state--${state.toLowerCase()}`}>{BANNER_STATE_LABELS[state]}</span>;
}
