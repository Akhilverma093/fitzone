import { useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { cn } from '../../utils/cn';

export default function MediaImage({
  src,
  alt,
  className = '',
  loading = 'lazy',
}) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'bg-surface-secondary flex items-center justify-center text-on-surface-muted/40',
          className
        )}
      >
        <Dumbbell className="w-10 h-10" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      onError={() => setHasError(true)}
      className={className}
    />
  );
}
