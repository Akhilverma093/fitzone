import Button from '../ui/Button';

export function AdminErrorBanner({ message, onRetry }) {
  return (
    <div className="bg-surface-card border border-error/40 rounded-md p-8 flex flex-col items-start gap-4">
      <p className="font-body text-body-md text-on-surface">{message}</p>
      {typeof onRetry === 'function' ? (
        <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function AdminEmptyState({ icon: Icon, title, description, action = null }) {
  return (
    <section className="bg-surface-card border border-outline rounded-md p-10 text-center flex flex-col items-center gap-4">
      {Icon ? (
        <span className="w-12 h-12 rounded-full bg-surface-secondary border border-outline flex items-center justify-center text-primary">
          <Icon className="w-6 h-6" aria-hidden="true" />
        </span>
      ) : null}
      <h2 className="font-headline text-headline-sm uppercase text-on-surface">
        {title}
      </h2>
      {description ? (
        <p className="font-body text-body-sm text-on-surface-muted max-w-md">
          {description}
        </p>
      ) : null}
      {action}
    </section>
  );
}
