import { useLanguage } from '../i18n/locale';
import type { ReactNode } from 'react';

export interface PageHeaderProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function PageHeader({ title, description, action }: PageHeaderProps) {
  useLanguage();
  return (
    <div className="page-heading mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink [overflow-wrap:anywhere] sm:text-[32px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-sm text-secondary sm:text-[15px]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="min-w-0 sm:max-w-[50%]">{action}</div>}
    </div>
  );
}
