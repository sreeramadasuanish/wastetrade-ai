import { translate as ui, useLanguage } from '../i18n/locale';
import { useModal, trapTab } from './keyboard';
import { X } from 'lucide-react';
import { Button } from './Button';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  isLoading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useLanguage();
  const dialogRef = useModal(open);

  if (!open) return null;

  return (
    <dialog
        ref={dialogRef}
        onCancel={event=>{event.preventDefault(); if(!isLoading)onCancel();}}
        onClick={event=>{
          if (event.target!==event.currentTarget) return;
          const rect=event.currentTarget.getBoundingClientRect();
          if (!isLoading && (event.clientX<rect.left || event.clientX>rect.right ||
              event.clientY<rect.top || event.clientY>rect.bottom)) onCancel();
        }}
        onKeyDown={trapTab}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-description"
        aria-busy={isLoading}
        className="m-auto max-h-[90dvh] w-[min(94vw,28rem)] backdrop:bg-ink/40 max-w-md overflow-y-auto rounded-[12px] border border-border-subtle bg-white p-6 shadow-xl focus:outline-none"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="confirm-dialog-title" className="text-lg font-semibold text-ink">
            {ui(title)}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            aria-label={ui("Close dialog")}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-secondary hover:bg-canvas hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p id="confirm-dialog-description" className="mt-2 text-sm text-secondary [overflow-wrap:anywhere]">
          {description}
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel} disabled={isLoading}>
            {ui(cancelLabel)}
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            onClick={onConfirm}
            isLoading={isLoading}
          >
            {ui(confirmLabel)}
          </Button>
        </div>
    </dialog>
  );
}
