import AdminModal from './AdminModal';
import Button from '../ui/Button';
import StatusBadge from '../ui/StatusBadge';
import { formatDate, formatDateTime, formatINR } from '../../utils/formatters';

export default function PaymentDetailModal({ payment, onClose }) {
  return (
    <AdminModal
      open={Boolean(payment)}
      onClose={onClose}
      title="Payment Transaction Details"
      subtitle="Read-only verified Razorpay transaction inspection."
      maxWidthClass="max-w-2xl"
      footer={
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      {payment ? (
        <div className="flex flex-col gap-5">
          <div className="bg-surface-secondary border border-outline rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-label text-label-sm uppercase text-on-surface-muted">
                Transaction Amount
              </p>
              <p className="font-headline text-display-lg text-primary tabular-nums">
                {formatINR(payment.amount)}
              </p>
            </div>
            <div className="flex flex-col items-start sm:items-end gap-1.5">
              <StatusBadge status={payment.status} compact />
              <span className="font-body text-label-sm text-on-surface-muted">
                Currency: {payment.currency || 'INR'} • Method:{' '}
                {(payment.paymentMethod || '—').toUpperCase()}
              </span>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-surface-secondary border border-outline rounded-md p-5 text-body-sm">
            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Member
              </dt>
              <dd className="text-on-surface mt-0.5">
                {payment.user?.name || 'Member'}
              </dd>
              <dd className="text-on-surface-muted">
                {payment.user?.email || payment.userId}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Plan Purchased
              </dt>
              <dd className="text-on-surface mt-0.5">
                {payment.plan?.name || payment.planSnapshot?.name || 'Membership Plan'}
              </dd>
              <dd className="text-on-surface-muted">
                Duration: {payment.planSnapshot?.durationDays || payment.plan?.durationDays || '—'} days
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Razorpay Order ID
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums break-all">
                {payment.razorpayOrderId || '—'}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Razorpay Payment ID
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums break-all">
                {payment.razorpayPaymentId || '—'}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Receipt Reference
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums break-all">
                {payment.receipt || '—'}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Verification Channel
              </dt>
              <dd className="text-on-surface mt-0.5 uppercase">
                {payment.verifiedVia || 'Pending / Unverified'}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Created At
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums">
                {formatDateTime(payment.createdAt)}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Paid At
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums">
                {payment.paidAt ? formatDateTime(payment.paidAt) : '—'}
              </dd>
            </div>

            {payment.membership ? (
              <div className="sm:col-span-2 pt-2 border-t border-outline">
                <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                  Linked Membership Period
                </dt>
                <dd className="text-on-surface mt-0.5 tabular-nums">
                  {formatDate(payment.membership.startDate)} →{' '}
                  {formatDate(payment.membership.endDate)} ({payment.membership.status})
                </dd>
              </div>
            ) : null}

            {payment.failureReason ? (
              <div className="sm:col-span-2 pt-2 border-t border-outline">
                <dt className="font-label text-label-sm uppercase text-error">
                  Gateway Failure Reason
                </dt>
                <dd className="text-error mt-0.5">{payment.failureReason}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : null}
    </AdminModal>
  );
}
