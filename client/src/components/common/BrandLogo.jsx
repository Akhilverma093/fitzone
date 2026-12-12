import { Link } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { cn } from '../../utils/cn';

export default function BrandLogo({ to = '/', size = 'md', className = '' }) {
  const iconBoxSize = size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  const iconSize = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';

  return (
    <Link
      to={to}
      className={cn(
        'inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded',
        className
      )}
    >
      <span
        className={cn(
          'rounded bg-primary text-on-primary flex items-center justify-center shrink-0',
          iconBoxSize
        )}
      >
        <Zap className={cn(iconSize, 'fill-current')} aria-hidden="true" />
      </span>
      <span className="font-headline text-headline-sm uppercase tracking-wider text-on-surface">
        FIT<span className="text-primary">ZONE</span>
      </span>
    </Link>
  );
}
