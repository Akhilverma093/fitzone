import { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';

/**
 * Reusable accessible dark-theme modal dialog for member dashboard detail views.
 */
export default function DashboardModal({
  open,
  onClose,
  title,
  subtitle = '',
  maxWidthClass = 'max-w-2xl',
  children,
  footer = null,
}) {
  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={cn(
          'w-full bg-surface-card border border-outline rounded-md shadow-2xl flex flex-col max-h-[90vh]',
          maxWidthClass
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-6 py-5 border-b border-outline flex items-start justify-between gap-4 shrink-0">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-headline-sm uppercase text-on-surface">
              {title}
            </h2>
            {subtitle ? (
              <p className="font-body text-body-sm text-on-surface-muted">
                {subtitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded bg-surface-secondary border border-outline text-on-surface-muted hover:text-primary hover:border-primary transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="p-6 overflow-y-auto flex-1">{children}</div>

        {footer ? (
          <footer className="px-6 py-4 border-t border-outline bg-surface-secondary/60 flex flex-wrap items-center justify-end gap-3 shrink-0">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>
  );
}
