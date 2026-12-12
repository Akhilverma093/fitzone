import { CheckCircle2 } from 'lucide-react';
import Button from '../ui/Button';
import { formatINR } from '../../utils/formatters';
import { cn } from '../../utils/cn';

export default function PlanCard({
  plan,
  compact = false,
  actionTo,
  actionLabel = 'Choose Plan',
}) {
  const {
    name,
    durationLabel,
    price,
    billingSuffix,
    description,
    isPopular,
    features = [],
    homeFeatures = [],
  } = plan;

  const displayFeatures = compact && homeFeatures.length > 0 ? homeFeatures : features;
  const targetRoute = actionTo || `/signup?plan=${plan.slug}`;

  return (
    <article
      className={cn(
        'bg-surface-card rounded-md flex flex-col justify-between transition-colors duration-state-change',
        compact ? 'p-7 gap-6' : 'p-8 gap-8',
        isPopular
          ? 'border-2 border-primary shadow-[0_0_32px_rgba(182,255,0,0.16)]'
          : 'border border-outline'
      )}
    >
      <div className={cn('flex flex-col', compact ? 'gap-4' : 'gap-5')}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3
              className={cn(
                'font-headline uppercase text-on-surface',
                compact ? 'text-headline-sm' : 'text-headline-md'
              )}
            >
              {name}
            </h3>
            <p className="font-body text-body-sm text-on-surface-muted">
              {durationLabel}
            </p>
          </div>
          {isPopular ? (
            <span className="px-3 py-1 rounded-full bg-primary text-on-primary font-label text-label-md uppercase tracking-wide shrink-0">
              MOST POPULAR
            </span>
          ) : null}
        </div>

        <div className="flex items-baseline gap-2">
          <p
            className={cn(
              'font-headline text-display-lg tabular-nums',
              isPopular ? 'text-primary' : 'text-on-surface'
            )}
          >
            {formatINR(price)}
          </p>
          {!compact && billingSuffix ? (
            <span className="font-body text-body-sm text-on-surface-muted">
              {billingSuffix}
            </span>
          ) : null}
        </div>

        {!compact && description ? (
          <p className="font-body text-body-sm text-on-surface-muted">
            {description}
          </p>
        ) : null}

        <ul
          className={cn(
            'flex flex-col border-t border-outline',
            compact ? 'gap-3 pt-3' : 'gap-3.5 pt-4'
          )}
        >
          {displayFeatures.map((item) => (
            <li
              key={item}
              className="flex items-center gap-3 text-body-sm text-on-surface"
            >
              <CheckCircle2
                className="w-[18px] h-[18px] text-primary shrink-0"
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <footer>
        <Button
          to={targetRoute}
          variant={isPopular ? 'primary' : 'secondary'}
          size={compact ? 'md' : 'lg'}
          fullWidth
        >
          {actionLabel}
        </Button>
      </footer>
    </article>
  );
}
