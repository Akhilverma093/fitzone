import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

const VARIANT_CLASSES = {
  primary:
    'bg-primary text-on-primary shadow-[0_0_20px_rgba(182,255,0,0.22)] hover:brightness-110 active:scale-[0.98]',
  secondary:
    'bg-surface-secondary border border-outline-strong text-on-surface hover:border-primary hover:text-primary',
  tertiary:
    'bg-transparent text-on-surface hover:text-primary hover:bg-surface-card',
  outline:
    'bg-surface-card/90 border border-outline-strong text-on-surface hover:border-primary hover:text-primary',
  danger:
    'bg-error/15 border border-error/40 text-error hover:bg-error hover:text-on-error',
};

const SIZE_CLASSES = {
  sm: 'px-4 py-2 text-label-md',
  md: 'px-5 py-2.5 text-label-lg',
  lg: 'px-7 py-3.5 text-label-lg',
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  to,
  type = 'button',
  fullWidth = false,
  loading = false,
  disabled = false,
  leftIcon: LeftIcon,
  rightIcon: RightIcon,
  className = '',
  ...props
}) {
  const classes = cn(
    'inline-flex items-center justify-center gap-2 rounded font-label uppercase tracking-wide transition-all duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:pointer-events-none',
    VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
    SIZE_CLASSES[size] || SIZE_CLASSES.md,
    fullWidth && 'w-full',
    className
  );

  const content = (
    <>
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
      ) : LeftIcon ? (
        <LeftIcon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
      ) : null}
      <span>{children}</span>
      {!loading && RightIcon ? (
        <RightIcon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
      ) : null}
    </>
  );

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {content}
      </Link>
    );
  }

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={classes}
      {...props}
    >
      {content}
    </button>
  );
}
