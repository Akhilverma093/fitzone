import DashboardModal from './DashboardModal';
import Button from '../ui/Button';
import StatusBadge from '../ui/StatusBadge';
import {
  formatDate,
  formatDateTime,
  formatINR,
  formatRemainingDays,
} from '../../utils/formatters';

/**
 * Customer read-only modal showing details for a specific membership record.
 */
export default function CustomerMembershipDetailModal({ membership, onClose }) {
  const plan = membership?.plan || null;
  const sourceStatus =
    membership?.source === 'admin_grant' || membership?.isManualGrant
      ? 'admin_grant'
      : 'razorpay';

  return (
    <DashboardModal
      open={Boolean(membership)}
      onClose={onClose}
      title="Membership Record Details"
      subtitle="Subscription period, plan details, and activation source."
      maxWidthClass="max-w-xl"
      footer={
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      {membership ? (
        <div className="flex flex-col gap-5">
          <div className="bg-surface-secondary border border-outline rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-label text-label-sm uppercase text-on-surface-muted">
                Plan
              </p>
              <p className="font-headline text-headline-md text-on-surface uppercase">
                {plan?.name || 'Membership Plan'}
              </p>
              {plan ? (
                <p className="font-body text-body-sm text-on-surface-muted mt-0.5 tabular-nums">
                  {formatINR(plan.price)} • {plan.durationMonths}{' '}
                  {plan.durationMonths === 1 ? 'Month' : 'Months'} (
                  {plan.durationDays} Days)
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={membership.effectiveStatus} compact />
              <StatusBadge status={sourceStatus} />
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-surface-secondary border border-outline rounded-md p-5 text-body-sm">
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Start Date
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums">
                {formatDate(membership.startDate)}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Expiry Date
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums">
                {formatDate(membership.endDate)}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                {membership.effectiveStatus === 'scheduled'
                  ? 'Starts In'
                  : 'Remaining Time'}
              </dt>
              <dd className="text-primary font-semibold mt-0.5 tabular-nums">
                {membership.effectiveStatus === 'scheduled'
                  ? formatRemainingDays(membership.startsInDays)
                  : formatRemainingDays(membership.remainingDays)}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Created At
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums">
                {formatDateTime(membership.createdAt)}
              </dd>
            </div>
          </dl>

          {membership.notes ? (
            <div className="rounded border border-outline bg-surface-secondary p-4">
              <p className="font-label text-label-sm uppercase text-on-surface-muted">
                Record Note
              </p>
              <p className="font-body text-body-sm text-on-surface mt-1">
                {membership.notes}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </DashboardModal>
  );
}
