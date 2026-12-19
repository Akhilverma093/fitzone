import { CalendarClock, Zap } from 'lucide-react';
import Button from '../ui/Button';
import StatusBadge from '../ui/StatusBadge';
import {
  calculateCoverageProgress,
  formatDate,
  formatRemainingDays,
} from '../../utils/formatters';

export default function MembershipSummaryCard({
  membershipData,
  actionTo = '/dashboard/membership',
  actionLabel,
  hideAction = false,
}) {
  const status = membershipData?.status || 'none';
  const membership = membershipData?.membership || null;
  const coverage = membershipData?.coverage || {
    startDate: null,
    endDate: null,
    currentPeriodEndDate: null,
    remainingDays: 0,
    currentPeriodRemainingDays: 0,
    startsInDays: 0,
    isExpiringSoon: false,
    queuedRenewalsCount: 0,
  };
  const plan = membership?.plan || null;

  if (status === 'none' || !membership) {
    return (
      <section className="bg-surface-card border border-outline rounded-md p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <StatusBadge status="none" />
          </div>
          <h2 className="font-headline text-headline-md uppercase text-on-surface">
            No Active Membership Yet
          </h2>
          <p className="font-body text-body-md text-on-surface-muted max-w-xl">
            You do not have an active FitZone subscription yet. Explore our Monthly, Half-Yearly, or Yearly plans to get started.
          </p>
        </div>

        {!hideAction ? (
          <div className="shrink-0">
            <Button to={actionTo} variant="primary" size="lg" leftIcon={Zap}>
              {actionLabel || 'Browse Plans'}
            </Button>
          </div>
        ) : null}
      </section>
    );
  }

  const isScheduled = status === 'scheduled';
  const isActive = status === 'active';
  const hasQueuedRenewals = coverage.queuedRenewalsCount > 0;
  const progress = isActive
    ? calculateCoverageProgress({
        startDate: coverage.startDate,
        endDate: coverage.endDate,
        remainingDays: coverage.remainingDays,
      })
    : null;

  const ctaText =
    actionLabel || (isActive || isScheduled ? 'Renew Membership' : 'Choose a Plan');

  return (
    <section
      className={`bg-surface-card rounded-md p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8 ${
        isActive
          ? 'border border-primary/40 shadow-[0_0_24px_rgba(182,255,0,0.08)]'
          : 'border border-outline'
      }`}
    >
      <div className="flex flex-col gap-5 flex-1">
        <div className="flex flex-wrap items-center gap-3">
          {plan ? (
            <span className="px-3 py-1 rounded-full bg-primary text-on-primary font-label text-label-md uppercase">
              {plan.name} • {plan.durationMonths}{' '}
              {plan.durationMonths === 1 ? 'Month' : 'Months'}
            </span>
          ) : null}
          <StatusBadge
            status={status}
            isExpiringSoon={coverage.isExpiringSoon}
          />
          {hasQueuedRenewals ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-secondary border border-outline font-label text-label-sm uppercase text-primary">
              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                +{coverage.queuedRenewalsCount} Queued{' '}
                {coverage.queuedRenewalsCount === 1 ? 'Renewal' : 'Renewals'}
              </span>
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2">
          <div>
            <p className="font-label text-label-md uppercase text-on-surface-muted">
              {isScheduled ? 'Scheduled Start' : 'Start Date'}
            </p>
            <p className="font-title text-title-lg text-on-surface tabular-nums mt-1">
              {formatDate(coverage.startDate)}
            </p>
          </div>

          <div>
            <p className="font-label text-label-md uppercase text-on-surface-muted">
              {hasQueuedRenewals ? 'Continuous Expiry' : 'Expiry Date'}
            </p>
            <p className="font-title text-title-lg text-on-surface tabular-nums mt-1">
              {formatDate(coverage.endDate)}
            </p>
          </div>

          <div>
            <p className="font-label text-label-md uppercase text-on-surface-muted">
              {isScheduled ? 'Starts In' : 'Days Remaining'}
            </p>
            {isScheduled ? (
              <p className="font-headline text-headline-md text-warning tabular-nums mt-0.5">
                {formatRemainingDays(coverage.startsInDays)}
              </p>
            ) : (
              <p
                className={`font-headline text-headline-md tabular-nums mt-0.5 ${
                  isActive
                    ? coverage.isExpiringSoon
                      ? 'text-warning'
                      : 'text-primary'
                    : 'text-error'
                }`}
              >
                {formatRemainingDays(coverage.remainingDays)}
              </p>
            )}
          </div>
        </div>

        {isActive && progress && progress.totalDays > 0 ? (
          <div className="flex flex-col gap-1.5 pt-1">
            <div className="flex items-center justify-between text-label-sm font-label uppercase text-on-surface-muted tabular-nums">
              <span>Coverage Remaining</span>
              <span>{progress.remainingPercent}% left</span>
            </div>
            <div
              className="w-full h-2 rounded-full bg-surface-secondary border border-outline overflow-hidden"
              role="progressbar"
              aria-label="Membership coverage remaining"
              aria-valuenow={progress.remainingPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  coverage.isExpiringSoon ? 'bg-warning' : 'bg-primary'
                }`}
                style={{ width: `${progress.remainingPercent}%` }}
              />
            </div>
          </div>
        ) : null}

        {isActive && hasQueuedRenewals && coverage.currentPeriodEndDate ? (
          <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
            Current billing period ends {formatDate(coverage.currentPeriodEndDate)} (
            {formatRemainingDays(coverage.currentPeriodRemainingDays)}); queued renewals extend coverage through {formatDate(coverage.endDate)}.
          </p>
        ) : null}

        {isScheduled ? (
          <p className="font-body text-body-sm text-warning">
            Your membership is scheduled to start on{' '}
            {formatDate(coverage.startDate)} (0 active days counted before start date).
          </p>
        ) : isActive && coverage.isExpiringSoon ? (
          <p className="font-body text-body-sm text-warning">
            Your membership expires in {formatRemainingDays(coverage.remainingDays)}. Renew early to keep continuous access.
          </p>
        ) : null}
      </div>

      {!hideAction ? (
        <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
          <Button to={actionTo} variant="primary" size="lg" leftIcon={Zap}>
            {ctaText}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
