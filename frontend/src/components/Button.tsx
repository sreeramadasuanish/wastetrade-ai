import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  isLoading?: boolean;
  icon?: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-forest text-white hover:bg-forest-hover border border-forest disabled:opacity-60',
  secondary:
    'bg-white text-ink hover:bg-mint hover:border-blue-300 border border-border-subtle disabled:opacity-60',
  danger:
    'bg-error text-white hover:bg-red-700 border border-error disabled:opacity-60',
  ghost:
    'bg-transparent text-ink hover:bg-mint/60 border border-transparent disabled:opacity-60',
};

const base = 'inline-flex max-w-full min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors cursor-pointer';

export function ActionLink({variant='secondary',className='',...props}:LinkProps & {variant?:ButtonVariant}) {
  return <Link {...props} className={`${base} ${variantClasses[variant]} ${className}`}/>;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    isLoading = false,
    icon,
    children,
    className = '',
    disabled,
    type = 'button',
    ...props
  },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      className={`${base} disabled:cursor-not-allowed ${variantClasses[variant]} ${className}`}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        icon && <span className="shrink-0" aria-hidden="true">{icon}</span>
      )}
      <span>{children}</span>
    </button>
  );
});
