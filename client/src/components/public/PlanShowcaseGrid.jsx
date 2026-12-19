import Button from '../ui/Button';
import Loading from '../ui/Loading';
import PlanCard from './PlanCard';

export default function PlanShowcaseGrid({
  plans = [],
  loading = false,
  error = '',
  onRetry,
  compact = false,
  getActionTo,
  actionLabel = 'Choose Plan',
}) {
  if (loading) {
    return <Loading label="Loading membership plans..." />;
  }

  if (error) {
    return (
      <div className="bg-surface-card border border-error/40 rounded-md p-8 text-center flex flex-col items-center gap-4 max-w-xl mx-auto">
        <p className="font-body text-body-md text-on-surface">{error}</p>
        {typeof onRetry === 'function' ? (
          <Button type="button" variant="secondary" size="md" onClick={onRetry}>
            Try Again
          </Button>
        ) : null}
      </div>
    );
  }

  if (plans.length === 0) {
    return (
      <div className="bg-surface-card border border-outline rounded-md p-8 text-center max-w-xl mx-auto">
        <p className="font-body text-body-md text-on-surface-muted">
          No active membership plans are currently available.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`grid grid-cols-1 lg:grid-cols-3 items-stretch ${
        compact ? 'gap-6' : 'gap-8'
      }`}
    >
      {plans.map((plan) => (
        <PlanCard
          key={plan.id || plan.slug}
          plan={plan}
          compact={compact}
          actionTo={typeof getActionTo === 'function' ? getActionTo(plan) : undefined}
          actionLabel={actionLabel}
        />
      ))}
    </div>
  );
}
