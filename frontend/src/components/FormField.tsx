import { translate as ui, useLanguage } from '../i18n/locale';
import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

export interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
}

export function FormField({
  id,
  label,
  required = false,
  hint,
  error,
  children,
}: FormFieldProps) {
  useLanguage();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-medium text-ink sm:text-sm">
          {ui(label)}
          {required && (
            <span className="ml-0.5 text-error" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {error && (
          <span
            id={`${id}-error`}
            className="inline-flex items-center gap-1 text-xs font-medium text-error"
            role="alert"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {ui(error)}
          </span>
        )}
      </div>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-secondary">
          {ui(hint)}
        </p>
      )}
    </div>
  );
}

export const fieldInputClass =
  'w-full min-h-[44px] rounded-[10px] border border-border-subtle bg-white px-3 py-2 text-sm text-ink placeholder:text-secondary transition-colors focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/30 disabled:bg-canvas disabled:text-secondary';
