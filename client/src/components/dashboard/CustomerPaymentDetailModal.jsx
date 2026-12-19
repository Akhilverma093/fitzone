import { Copy } from 'lucide-react';
import toast from 'react-hot-toast';
import DashboardModal from './DashboardModal';
import Button from '../ui/Button';
import StatusBadge from '../ui/StatusBadge';
import {
  formatDate,
  formatDateTime,
  formatINR,
  getPrimaryPaymentReference,
} from '../../utils/formatters';

/**
 * Customer read-only modal displaying sanitized Razorpay transaction and membership link details.
 */
export default function CustomerPaymentDetailModal({ payment, onClose }) {
  async function handleCopyReference() {
    const ref = getPrimaryPaymentReference(payment);
    if (!ref || ref === '—') return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(ref);
        toast.success('Transaction reference copied.');
      } else {
        toast.error('Clipboard is unavailable in this browser.');
      }
    } catch {
      toast.error('Unable to copy reference.');
    }
  }

  const primaryRef = getPrimaryPaymentReference(payment);
  const planName =
    payment?.plan?.name || payment?.planSnapshot?.name || 'Membership Plan';
  const durationDays =
    payment?.planSnapshot?.durationDays || payment?.plan?.durationDays || null;

  return (
    <DashboardModal
      open={Boolean(payment)}
      onClose={onClose}
      title="Transaction Details"
      subtitle="Verified Razorpay payment summary and billing reference."
      maxWidthClass="max-w-2xl"
      footer={
        <>
          {primaryRef !== '—' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={Copy}
              onClick={handleCopyReference}
            >
              Copy Reference
            </Button>
          ) : null}
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      {payment ? (
        <div className="flex flex-col gap-5">
          <div className="bg-surface-secondary border border-outline rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-label text-label-sm uppercase text-on-surface-muted">
                Amount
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
                Plan
              </dt>
              <dd className="text-on-surface mt-0.5">{planName}</dd>
              <dd className="text-on-surface-muted">
                {durationDays ? `Duration: ${durationDays} Days` : 'Standard Plan'}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Verification Channel
              </dt>
              <dd className="text-on-surface mt-0.5 uppercase">
                {payment.verifiedVia || 'Awaiting Verification'}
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
                Razorpay Order ID
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums break-all">
                {payment.razorpayOrderId || '—'}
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
                Payment Date
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums">
                {formatDateTime(payment.paidAt || payment.createdAt)}
              </dd>
            </div>

            <div>
              <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                Order Created
              </dt>
              <dd className="text-on-surface mt-0.5 tabular-nums">
                {formatDateTime(payment.createdAt)}
              </dd>
            </div>

            {payment.membership ? (
              <div className="sm:col-span-2 pt-3 border-t border-outline flex flex-wrap items-center justify-between gap-3">
                <div>
                  <dt className="font-label text-label-sm uppercase text-on-surface-muted">
                    Activated Membership Coverage
                  </dt>
                  <dd className="text-on-surface mt-0.5 tabular-nums">
                    {formatDate(payment.membership.startDate)} –{' '}
                    {formatDate(payment.membership.endDate)}
                  </dd>
                </div>
                <StatusBadge status={payment.membership.status} compact />
              </div>
            ) : null}
          </dl>

          {payment.status === 'pending' ? (
            <div className="rounded border border-warning/40 bg-warning/10 p-4 font-body text-body-sm text-warning">
              This transaction is pending confirmation. If funds were debited, Razorpay verification will settle it automatically without duplicate charges.
            </div>
          ) : null}

          {payment.status === 'failed' && payment.failureReason ? (
            <div className="rounded border border-error/40 bg-error/10 p-4">
              <p className="font-label text-label-sm uppercase text-error">
                Gateway Failure Note
              </p>
              <p className="font-body text-body-sm text-on-surface mt-1">
                {payment.failureReason}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </DashboardModal>
  );
}
