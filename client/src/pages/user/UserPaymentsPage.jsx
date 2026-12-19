import { useCallback, useEffect, useState } from 'react';
import { Eye, Receipt } from 'lucide-react';
import SectionHeading from '../../components/common/SectionHeading';
import CustomerPaymentDetailModal from '../../components/dashboard/CustomerPaymentDetailModal';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import StatusBadge from '../../components/ui/StatusBadge';
import { paymentService } from '../../services/paymentService';
import {
  formatDate,
  formatINR,
  getPrimaryPaymentReference,
} from '../../utils/formatters';

export default function UserPaymentsPage() {
  const [payments, setPayments] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadPayments = useCallback(async (targetPage) => {
    setLoading(true);
    setError('');
    try {
      const data = await paymentService.getMyPaymentHistory({
        page: targetPage,
        limit: 10,
      });
      setPayments(data.payments || []);
      setPagination(
        data.pagination || {
          page: targetPage,
          limit: 10,
          total: 0,
          totalPages: 1,
        }
      );
    } catch (err) {
      setError(err?.normalizedMessage || 'Unable to load payment history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPayments(page);
  }, [loadPayments, page]);

  return (
    <>
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-6">
        <SectionHeading
          eyebrow="Member Dashboard"
          title="PAYMENT"
          highlight="HISTORY"
          subtitle="Review your Razorpay orders, verified transactions, and subscription billing records."
          as="h1"
          size="lg"
        />
        <span className="font-label text-label-md text-on-surface-muted tabular-nums">
          Total Transactions: {pagination.total}
        </span>
      </header>

      {loading ? (
        <Loading label="Loading payment history..." />
      ) : error ? (
        <div
          role="alert"
          className="bg-surface-card border border-error/40 rounded-md p-8 flex flex-col items-start gap-4"
        >
          <p className="font-body text-body-md text-on-surface">{error}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => loadPayments(page)}
          >
            Retry
          </Button>
        </div>
      ) : payments.length === 0 ? (
        <section className="bg-surface-card border border-outline rounded-md p-10 text-center flex flex-col items-center gap-4">
          <span className="w-12 h-12 rounded-full bg-surface-secondary border border-outline flex items-center justify-center text-primary">
            <Receipt className="w-6 h-6" aria-hidden="true" />
          </span>
          <h2 className="font-headline text-headline-sm uppercase text-on-surface">
            No Payments Yet
          </h2>
          <p className="font-body text-body-sm text-on-surface-muted max-w-md">
            Once you purchase or renew a FitZone membership, every transaction and order reference will appear here.
          </p>
          <Button to="/dashboard/membership" variant="primary" size="md">
            Explore Membership Plans
          </Button>
        </section>
      ) : (
        <section className="flex flex-col gap-4">
          <div className="w-full overflow-x-auto bg-surface-card border border-outline rounded-md">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-secondary border-b border-outline">
                <tr>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Order / Payment ID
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
                    Method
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
                {payments.map((payment) => {
                  const primaryRef = getPrimaryPaymentReference(payment);
                  return (
                    <tr
                      key={payment.id}
                      className="hover:bg-surface-secondary/40 transition-colors"
                    >
                      <td className="px-5 py-4 font-body text-body-sm text-on-surface tabular-nums">
                        <div>{primaryRef}</div>
                        {payment.razorpayPaymentId && payment.razorpayOrderId ? (
                          <div className="text-on-surface-muted text-label-sm">
                            {payment.razorpayOrderId}
                          </div>
                        ) : payment.receipt && primaryRef !== payment.receipt ? (
                          <div className="text-on-surface-muted text-label-sm">
                            {payment.receipt}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-5 py-4 font-body text-body-md text-on-surface">
                        <div>
                          {payment.plan?.name ||
                            payment.planSnapshot?.name ||
                            'Membership Plan'}
                        </div>
                        {payment.membership ? (
                          <div className="text-label-sm text-on-surface-muted tabular-nums">
                            {formatDate(payment.membership.startDate)} –{' '}
                            {formatDate(payment.membership.endDate)}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-5 py-4 font-body text-body-md text-on-surface-muted tabular-nums">
                        {formatDate(payment.paidAt || payment.createdAt)}
                      </td>
                      <td
                        className={`px-5 py-4 font-body text-body-md font-semibold tabular-nums ${
                          payment.status === 'paid'
                            ? 'text-primary'
                            : 'text-on-surface'
                        }`}
                      >
                        {formatINR(payment.amount)}
                      </td>
                      <td className="px-5 py-4 font-body text-body-sm text-on-surface-muted uppercase">
                        {payment.paymentMethod || '—'}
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
                          aria-label={`View transaction ${primaryRef}`}
                          onClick={() => setSelectedPayment(payment)}
                        >
                          View
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
              <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                Page {pagination.page} of {pagination.totalPages} • Total records:{' '}
                {pagination.total}
              </p>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() =>
                    setPage((p) => Math.min(pagination.totalPages, p + 1))
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      )}

      <CustomerPaymentDetailModal
        payment={selectedPayment}
        onClose={() => setSelectedPayment(null)}
      />
    </>
  );
}
