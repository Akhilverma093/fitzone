import { useCallback, useEffect, useState } from 'react';
import { IndianRupee, Receipt, Search } from 'lucide-react';
import SectionHeading from '../../components/common/SectionHeading';
import AdminPagination from '../../components/admin/AdminPagination';
import {
  AdminEmptyState,
  AdminErrorBanner,
} from '../../components/admin/AdminStateBlocks';
import PaymentDetailModal from '../../components/admin/PaymentDetailModal';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import StatusBadge from '../../components/ui/StatusBadge';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import { validatePaymentDateRange } from '../../utils/adminValidators';
import { formatDate, formatINR } from '../../utils/formatters';

export default function AdminPaymentsPage() {
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 300);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const [payments, setPayments] = useState([]);
  const [summary, setSummary] = useState({
    totalRevenue: 0,
    totalSuccessfulPayments: 0,
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedPayment, setSelectedPayment] = useState(null);

  const dateValidationError = validatePaymentDateRange({
    from: fromDate,
    to: toDate,
  });

  const loadPayments = useCallback(async () => {
    if (dateValidationError) return;
    setLoading(true);
    setError('');
    try {
      const data = await adminService.listPayments({
        status: statusFilter,
        search: debouncedSearch,
        from: fromDate,
        to: toDate,
        page,
        limit: 10,
      });
      setPayments(data.payments || []);
      setSummary(
        data.summary || { totalRevenue: 0, totalSuccessfulPayments: 0 }
      );
      setPagination(
        data.pagination || { page, limit: 10, total: 0, totalPages: 1 }
      );
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load payment transactions.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedSearch, fromDate, toDate, page, dateValidationError]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const hasFilters =
    statusFilter !== 'all' || Boolean(searchInput) || Boolean(fromDate) || Boolean(toDate);

  function handleResetFilters() {
    setStatusFilter('all');
    setSearchInput('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  return (
    <>
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-6">
        <SectionHeading
          eyebrow="Admin Console"
          title="PAYMENT"
          highlight="MANAGEMENT"
          subtitle="Read-only Razorpay transaction ledger, filtered paid revenue reporting, and order inspection."
          as="h1"
          size="lg"
        />
        <div className="bg-surface-card border border-outline rounded-md px-5 py-3.5 flex items-center gap-4 self-start sm:self-auto">
          <span className="w-10 h-10 rounded bg-primary-container text-primary flex items-center justify-center shrink-0">
            <IndianRupee className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-label text-label-sm uppercase text-on-surface-muted">
              Verified Paid Revenue
            </p>
            <p className="font-headline text-headline-md text-primary tabular-nums">
              {formatINR(summary.totalRevenue)}
              <span className="font-body text-body-sm text-on-surface-muted ml-2">
                ({summary.totalSuccessfulPayments} paid)
              </span>
            </p>
          </div>
        </div>
      </header>

      {/* Search, Status & Date Filters */}
      <section className="bg-surface-card border border-outline rounded-md p-4 flex flex-col gap-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5 relative">
            <label
              htmlFor="payment-search"
              className="block font-label text-label-sm uppercase text-on-surface-muted mb-1"
            >
              Search Member / Order / Payment ID
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-on-surface-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="payment-search"
                type="search"
                placeholder="Name, email, order_..., pay_..."
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded bg-surface-secondary border border-outline pl-10 pr-4 py-2 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="payment-status"
              className="block font-label text-label-sm uppercase text-on-surface-muted mb-1"
            >
              Status
            </label>
            <select
              id="payment-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded bg-surface-secondary border border-outline px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="payment-from"
              className="block font-label text-label-sm uppercase text-on-surface-muted mb-1"
            >
              From Date
            </label>
            <input
              id="payment-from"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="w-full rounded bg-surface-secondary border border-outline px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="payment-to"
              className="block font-label text-label-sm uppercase text-on-surface-muted mb-1"
            >
              To Date
            </label>
            <input
              id="payment-to"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="w-full rounded bg-surface-secondary border border-outline px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            />
          </div>

          <div className="md:col-span-1 flex justify-end">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!hasFilters}
              onClick={handleResetFilters}
              className="w-full"
            >
              Reset
            </Button>
          </div>
        </div>

        {dateValidationError ? (
          <p className="font-body text-body-sm text-error">
            {dateValidationError}
          </p>
        ) : null}
      </section>

      {loading ? (
        <Loading label="Loading payment transactions..." />
      ) : error ? (
        <AdminErrorBanner message={error} onRetry={loadPayments} />
      ) : payments.length === 0 ? (
        <AdminEmptyState
          icon={Receipt}
          title="No Matching Transactions"
          description="No Razorpay payment records match your active search, status, or date filters."
          action={
            hasFilters ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleResetFilters}
              >
                Clear Filters
              </Button>
            ) : null
          }
        />
      ) : (
        <section className="flex flex-col gap-4">
          <div className="w-full overflow-x-auto bg-surface-card border border-outline rounded-md">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-secondary border-b border-outline">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Order / Payment ID
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Member
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Plan
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Method
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Date
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted text-right">
                    Amount
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted text-right">
                    Details
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {payments.map((payment) => (
                  <tr key={payment.id}>
                    <td className="px-5 py-4 font-body text-body-sm text-on-surface tabular-nums">
                      <div>
                        {payment.razorpayPaymentId ||
                          payment.razorpayOrderId ||
                          payment.receipt ||
                          '—'}
                      </div>
                      {payment.razorpayPaymentId && payment.razorpayOrderId ? (
                        <div className="text-label-sm text-on-surface-muted">
                          {payment.razorpayOrderId}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-body text-body-md text-on-surface">
                        {payment.user?.name || 'Member'}
                      </p>
                      <p className="font-body text-body-sm text-on-surface-muted">
                        {payment.user?.email || '—'}
                      </p>
                    </td>
                    <td className="px-5 py-4 font-body text-body-md text-on-surface">
                      {payment.plan?.name || payment.planSnapshot?.name || 'Plan'}
                    </td>
                    <td className="px-5 py-4 font-body text-body-sm text-on-surface-muted uppercase">
                      {payment.paymentMethod || '—'}
                    </td>
                    <td className="px-5 py-4 font-body text-body-sm text-on-surface-muted tabular-nums">
                      {formatDate(payment.paidAt || payment.createdAt)}
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge status={payment.status} compact />
                    </td>
                    <td
                      className={`px-5 py-4 font-body text-body-md font-semibold text-right tabular-nums ${
                        payment.status === 'paid' ? 'text-primary' : 'text-on-surface'
                      }`}
                    >
                      {formatINR(payment.amount)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Button
                        type="button"
                        variant="tertiary"
                        size="sm"
                        onClick={() => setSelectedPayment(payment)}
                      >
                        Inspect
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <AdminPagination pagination={pagination} onPageChange={setPage} />
        </section>
      )}

      <PaymentDetailModal
        payment={selectedPayment}
        onClose={() => setSelectedPayment(null)}
      />
    </>
  );
}
