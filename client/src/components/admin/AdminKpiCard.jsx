import { cn } from '../../utils/cn';

export default function AdminKpiCard({
  label,
  value,
  subtext = '',
  icon: Icon,
  highlight = false,
  subtextTone = 'muted',
}) {
  const subtextClass =
    subtextTone === 'primary'
      ? 'text-primary'
      : subtextTone === 'warning'
        ? 'text-warning'
        : subtextTone === 'error'
          ? 'text-error'
          : 'text-on-surface-muted';

  return (
    <article className="bg-surface-card border border-outline rounded-md p-6 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-on-surface-muted">
        <span className="font-label text-label-md uppercase">{label}</span>
        {Icon ? (
          <Icon
            className={cn(
              'w-5 h-5 shrink-0',
              subtextTone === 'error' ? 'text-error' : 'text-primary'
            )}
            aria-hidden="true"
          />
        ) : null}
      </div>
      <p
        className={cn(
          'font-headline text-display-lg tabular-nums',
          highlight ? 'text-primary' : 'text-on-surface'
        )}
      >
        {value}
      </p>
      {subtext ? (
        <p className={cn('font-body text-body-sm tabular-nums', subtextClass)}>
          {subtext}
        </p>
      ) : null}
    </article>
  );
}
