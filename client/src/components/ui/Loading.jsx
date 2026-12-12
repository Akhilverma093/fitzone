import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

export default function Loading({
  label = 'Loading FitZone...',
  fullScreen = false,
  className = '',
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-3 text-center',
        fullScreen ? 'min-h-screen bg-surface px-6' : 'py-12 px-6',
        className
      )}
    >
      <Loader2 className="w-8 h-8 text-primary animate-spin" aria-hidden="true" />
      {label ? (
        <p className="font-label text-label-md uppercase tracking-wider text-on-surface-muted">
          {label}
        </p>
      ) : null}
    </div>
  );
}
