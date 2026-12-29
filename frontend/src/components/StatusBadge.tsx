import { translate as ui, useLanguage } from '../i18n/locale';
export type BadgeTone = 'success' | 'neutral' | 'warning' | 'error' | 'mint';

export interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
}

const toneClasses: Record<BadgeTone, string> = {
  success: 'bg-green-50 text-green-800 border-green-200',
  mint: 'bg-mint text-forest border-emerald/25',
  neutral: 'bg-canvas text-secondary border-border-subtle',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  error: 'bg-red-50 text-red-700 border-red-200',
};

export function StatusBadge({ label, tone = 'neutral' }: StatusBadgeProps) {
  useLanguage();
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium max-w-full text-center ${toneClasses[tone]}`}
    >
      {ui(label)}
    </span>
  );
}
