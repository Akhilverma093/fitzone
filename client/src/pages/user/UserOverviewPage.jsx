import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CreditCard,
  Eye,
  Layers,
  Receipt,
  UserCog,
} from 'lucide-react';
import SectionHeading from '../../components/common/SectionHeading';
import CustomerPaymentDetailModal from '../../components/dashboard/CustomerPaymentDetailModal';
import MembershipSummaryCard from '../../components/dashboard/MembershipSummaryCard';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import StatusBadge from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { membershipService } from '../../services/membershipService';
import { paymentService } from '../../services/paymentService';
import {
  formatDate,
  formatINR,
  formatRemainingDays,
  getPrimaryPaymentReference,
} from '../../utils/formatters';

export default function UserOverviewPage() {
  const { user } = useAuth();
  const [currentData, setCurrentData] = useState(null);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [recentPayments, setRecentPayments] = useState([]);
  const [paymentsTotal, setPaymentsTotal] = useState(0);
  const [paymentsError, setPaymentsError] = useState('');
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    setPaymentsError('');
    try {
      const [currentResult, historyResult, paymentsResult] =
        await Promise.allSettled([
          membershipService.getMyCurrentMembership(),
          membershipService.getMyMembershipHistory({ page: 1, limit: 1 }),
          paymentService.getMyPaymentHistory({ page: 1, limit: 5 }),
        ]);

      if (currentResult.status === 'rejected') {
        throw currentResult.reason;
      }

      setCurrentData(currentResult.value);
      setHistoryTotal(
        historyResult.status === 'fulfilled'
          ? historyResult.value?.pagination?.total || 0
          : 0
      );

      if (paymentsResult.status === 'fulfilled') {
        setRecentPayments(paymentsResult.value?.payments || []);
        setPaymentsTotal(paymentsResult.value?.pagination?.total || 0);
      } else {
        setRecentPayments([]);
        setPaymentsTotal(0);
        setPaymentsError(
          paymentsResult.reason?.normalizedMessage ||
            'Recent payment history could not be loaded.'
        );
      }
    } catch (err) {
      setError(err?.normalizedMessage || 'Unable to load dashboard overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  if (loading) {
    return <Loading label="Loading member overview..." />;
  }

  if (error) {
    return (
      <div
        role="alert"
        className="bg-surface-card border border-error/40 rounded-md p-8 flex flex-col items-start gap-4"
      >
        <p className="font-body text-body-md text-on-surface">{error}</p>
        <Button type="button" variant="secondary" onClick={loadOverview}>
          Retry
        </Button>
      </div>
    );
  }

  const status = currentData?.status || 'none';
  const membership = currentData?.membership || null;
  const coverage = currentData?.coverage || {};
  const currentPlan = membership?.plan || null;
  const lastPayment = recentPayments[0] || null;

  return (
    <>
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-6">
        <SectionHeading
          eyebrow="Member Dashboard"
          title={`WELCOME BACK, ${user?.name || 'MEMBER'}`}
          as="h1"
          size="lg"
        />
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge
            status={status}
            isExpiringSoon={Boolean(coverage.isExpiringSoon)}
          />
          <Button
            to="/dashboard/profile"
            variant="secondary"
            size="sm"
            leftIcon={UserCog}
          >
            Edit Profile
          </Button>
        </div>
      </header>

      <MembershipSummaryCard
        membershipData={currentData}
        actionTo="/dashboard/membership"
      />

      <section
        aria-label="Quick metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch"
      >
        <article className="bg-surface-card border border-outline rounded-md p-6 flex flex-col gap-2">
          <div className="flex items-center justify-between text-on-surface-muted">
            <span className="font-label text-label-md uppercase">Current Plan</span>
            <CreditCard className="w-5 h-5 text-primary" aria-hidden="true" />
          </div>
          <p className="font-headline text-headline-lg text-on-surface uppercase">
            {currentPlan ? currentPlan.name : 'None'}
          </p>
          <p className="font-body text-body-sm text-primary tabular-nums">
            {currentPlan
              ? `${formatINR(currentPlan.price)} • ${currentPlan.durationDays} Days`
              : 'Select a plan to get started'}
          </p>
        </article>

        <article className="bg-surface-card border border-outline rounded-md p-6 flex flex-col gap-2">
          <div className="flex items-center justify-between text-on-surface-muted">
            <span className="font-label text-label-md uppercase">
              {status === 'scheduled' ? 'Starts In' : 'Days Remaining'}
            </span>
            <Calendar className="w-5 h-5 text-primary" aria-hidden="true" />
          </div>
          <p className="font-headline text-display-lg text-on-surface tabular-nums">
            {status === 'scheduled'
              ? formatRemainingDays(coverage.startsInDays)
              : formatRemainingDays(coverage.remainingDays)}
          </p>
          <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
            {status === 'scheduled'
              ? `Starts on ${formatDate(coverage.startDate)}`
              : coverage.endDate
                ? `Coverage ends ${formatDate(coverage.endDate)}`
                : 'No active coverage window'}
          </p>
        </article>

        <article className="bg-surface-card border border-outline rounded-md p-6 flex flex-col gap-2">
          <div className="flex items-center justify-between text-on-surface-muted">
            <span className="font-label text-label-md uppercase">Last Payment</span>
            <Receipt className="w-5 h-5 text-primary" aria-hidden="true" />
          </div>
          {lastPayment ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {formatINR(lastPayment.amount)}
                </p>
                <StatusBadge status={lastPayment.status} compact />
              </div>
              <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                {lastPayment.plan?.name ||
                  lastPayment.planSnapshot?.name ||
                  'Membership'}{' '}
                • {formatDate(lastPayment.paidAt || lastPayment.createdAt)}
              </p>
            </>
          ) : (
            <>
              <p className="font-headline text-headline-lg text-on-surface uppercase">
                None
              </p>
              <p className="font-body text-body-sm text-on-surface-muted">
                No transactions recorded yet
              </p>
            </>
          )}
        </article>

        <article className="bg-surface-card border border-outline rounded-md p-6 flex flex-col gap-2">
          <div className="flex items-center justify-between text-on-surface-muted">
            <span className="font-label text-label-md uppercase">
              Membership Records
            </span>
            <Layers className="w-5 h-5 text-primary" aria-hidden="true" />
          </div>
          <p className="font-headline text-display-lg text-on-surface tabular-nums">
            {historyTotal}
          </p>
          <p className="font-body text-body-sm text-on-surface-muted">
            {coverage.queuedRenewalsCount > 0
              ? `${coverage.queuedRenewalsCount} queued renewal${
                  coverage.queuedRenewalsCount > 1 ? 's' : ''
                } scheduled`
              : `${paymentsTotal} payment record${paymentsTotal === 1 ? '' : 's'}`}
          </p>
        </article>
      </section>

      <section aria-labelledby="recent-payments-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="recent-payments-heading"
            className="font-headline text-headline-md uppercase text-on-surface"
          >
            Recent Payment History
          </h2>
          <Button
            to="/dashboard/payments"
            variant="tertiary"
            size="sm"
            rightIcon={ArrowRight}
          >
            View All Payments
          </Button>
        </div>

        {paymentsError ? (
          <div className="bg-surface-card border border-error/40 rounded-md p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="font-body text-body-sm text-on-surface">
              {paymentsError}
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={loadOverview}>
              Retry
            </Button>
          </div>
        ) : recentPayments.length === 0 ? (
          <div className="bg-surface-card border border-outline rounded-md p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="font-title text-title-md text-on-surface">
                No Payments Recorded Yet
              </p>
              <p className="font-body text-body-sm text-on-surface-muted mt-1">
                Purchase or renew a membership plan to track orders and receipts here.
              </p>
            </div>
            <Button to="/dashboard/membership" variant="primary" size="sm">
              Browse Plans
            </Button>
          </div>
        ) : (
          <div className="w-full overflow-x-auto bg-surface-card border border-outline rounded-md">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-secondary border-b border-outline">
                <tr>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Reference
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Plan
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Date
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Amount
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted text-right"
                  >
                    Details
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {recentPayments.map((payment) => (
                  <tr key={payment.id} className="hover:bg-surface-secondary/40 transition-colors">
                    <td className="px-5 py-4 font-body text-body-sm text-on-surface tabular-nums">
                      {getPrimaryPaymentReference(payment)}
                    </td>
                    <td className="px-5 py-4 font-body text-body-md text-on-surface">
                      {payment.plan?.name ||
                        payment.planSnapshot?.name ||
                        'Membership Plan'}
                    </td>
                    <td className="px-5 py-4 font-body text-body-md text-on-surface-muted tabular-nums">
                      {formatDate(payment.paidAt || payment.createdAt)}
                    </td>
                    <td
                      className={`px-5 py-4 font-body text-body-md font-semibold tabular-nums ${
                        payment.status === 'paid' ? 'text-primary' : 'text-on-surface'
                      }`}
                    >
                      {formatINR(payment.amount)}
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge status={payment.status} compact />
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={Eye}
                        aria-label={`View transaction ${getPrimaryPaymentReference(payment)}`}
                        onClick={() => setSelectedPayment(payment)}
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <CustomerPaymentDetailModal
        payment={selectedPayment}
        onClose={() => setSelectedPayment(null)}
      />
    </>
  );
}
