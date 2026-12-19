import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Eye,
  Info,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import SectionHeading from '../../components/common/SectionHeading';
import CustomerMembershipDetailModal from '../../components/dashboard/CustomerMembershipDetailModal';
import MembershipSummaryCard from '../../components/dashboard/MembershipSummaryCard';
import PlanCard from '../../components/public/PlanCard';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import StatusBadge from '../../components/ui/StatusBadge';
import { useActivePlans } from '../../hooks/useActivePlans';
import { membershipService } from '../../services/membershipService';
import {
  generateIdempotencyKey,
  loadRazorpayScript,
  paymentService,
} from '../../services/paymentService';
import {
  formatDate,
  formatINR,
  formatRemainingDays,
} from '../../utils/formatters';

export default function UserMembershipPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedSlug = (searchParams.get('plan') || '').trim().toLowerCase();

  const {
    plans,
    loading: plansLoading,
    error: plansError,
    refetch: refetchPlans,
  } = useActivePlans();

  const [currentData, setCurrentData] = useState(null);
  const [historyData, setHistoryData] = useState({
    memberships: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
  });
  const [page, setPage] = useState(1);
  const [selectedMembership, setSelectedMembership] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutBanner, setCheckoutBanner] = useState(null);

  // One stable UUID idempotencyKey per checkout attempt; reused across network retries
  const checkoutAttemptRef = useRef({ slug: '', key: '' });

  const getOrCreateAttemptKey = useCallback((slug) => {
    if (
      checkoutAttemptRef.current.slug === slug &&
      checkoutAttemptRef.current.key
    ) {
      return checkoutAttemptRef.current.key;
    }
    const nextKey = generateIdempotencyKey();
    checkoutAttemptRef.current = { slug, key: nextKey };
    return nextKey;
  }, []);

  const rotateAttemptKey = useCallback((slug) => {
    const nextKey = generateIdempotencyKey();
    checkoutAttemptRef.current = { slug, key: nextKey };
    return nextKey;
  }, []);

  useEffect(() => {
    if (!selectedSlug) {
      checkoutAttemptRef.current = { slug: '', key: '' };
      setCheckoutBanner(null);
      return;
    }
    if (checkoutAttemptRef.current.slug !== selectedSlug) {
      checkoutAttemptRef.current = {
        slug: selectedSlug,
        key: generateIdempotencyKey(),
      };
      setCheckoutBanner(null);
    }
  }, [selectedSlug]);

  const loadMembershipData = useCallback(async (targetPage) => {
    setLoading(true);
    setError('');
    try {
      const [currentRes, historyRes] = await Promise.all([
        membershipService.getMyCurrentMembership(),
        membershipService.getMyMembershipHistory({ page: targetPage, limit: 10 }),
      ]);
      setCurrentData(currentRes);
      setHistoryData({
        memberships: historyRes.memberships || [],
        pagination: historyRes.pagination || {
          page: targetPage,
          limit: 10,
          total: 0,
          totalPages: 1,
        },
      });
    } catch (err) {
      setError(err?.normalizedMessage || 'Unable to load membership details.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMembershipData(page);
  }, [loadMembershipData, page]);

  // Resolve ?plan=<slug> strictly from fetched MongoDB plans (never send slug to /api/plans/:id)
  const selectedPlan = useMemo(() => {
    if (!selectedSlug || !plans.length) return null;
    return plans.find((plan) => plan.slug === selectedSlug) || null;
  }, [plans, selectedSlug]);

  const unknownPlanSelected =
    Boolean(selectedSlug) && !plansLoading && !plansError && !selectedPlan;

  async function handleProceedToPay() {
    if (!selectedPlan || checkoutBusy) return;
    setCheckoutBusy(true);
    setCheckoutBanner(null);

    try {
      const idempotencyKey = getOrCreateAttemptKey(selectedPlan.slug);
      const [orderData] = await Promise.all([
        paymentService.createOrder({
          planId: selectedPlan.id,
          idempotencyKey,
        }),
        loadRazorpayScript(),
      ]);

      const order = orderData.order;
      if (typeof window.Razorpay !== 'function') {
        throw new Error('Razorpay Checkout is unavailable in this browser.');
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: 'FitZone',
        description: `${order.plan.name} (${order.plan.durationDays} Days)`,
        prefill: order.prefill,
        theme: { color: '#B6FF00' },
        handler: async (response) => {
          try {
            const verifyRes = await paymentService.verifyPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });

            if (verifyRes.activated) {
              toast.success(
                verifyRes.message || 'Payment verified and membership activated!'
              );
              rotateAttemptKey(selectedPlan.slug);
              setSearchParams({});
              setPage(1);
              await loadMembershipData(1);
            } else {
              toast(
                verifyRes.message ||
                  'Payment is awaiting capture. Membership will activate once settled.'
              );
              setCheckoutBanner({
                tone: 'warning',
                message:
                  verifyRes.message ||
                  'Payment is authorized and awaiting capture. Do not pay again; your membership will activate automatically once capture settles.',
                allowResetKey: false,
              });
              await loadMembershipData(page);
            }
          } catch (verifyErr) {
            const msg =
              verifyErr?.normalizedMessage ||
              'Could not verify payment. If charged, webhook reconciliation will update your account.';
            toast.error(msg);
            setCheckoutBanner({
              tone: 'error',
              message: msg,
              allowResetKey: true,
            });
          } finally {
            setCheckoutBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            setCheckoutBusy(false);
            toast('Checkout closed. No membership changes were made.');
          },
        },
      });

      rzp.on('payment.failed', (failureEvent) => {
        const errInfo = failureEvent?.error || {};
        const reason =
          errInfo.description || 'Payment failed. Please try again.';
        toast.error(reason);
        setCheckoutBanner({
          tone: 'error',
          message: reason,
          allowResetKey: false,
        });
        setCheckoutBusy(false);

        // Informational client failure note only; never mutates Payment.status
        paymentService
          .reportPaymentFailure({
            razorpay_order_id:
              errInfo?.metadata?.order_id || order.orderId,
            reason,
            code: errInfo.code || '',
          })
          .catch(() => {});
      });

      rzp.open();
    } catch (err) {
      const apiCode = err?.response?.data?.code;
      const msg =
        err?.normalizedMessage || 'Unable to initiate Razorpay checkout.';
      toast.error(msg);
      setCheckoutBanner({
        tone: apiCode === 'ORDER_RECONCILIATION_REQUIRED' ? 'warning' : 'error',
        message: msg,
        allowResetKey: apiCode === 'ORDER_RECONCILIATION_REQUIRED',
      });
      setCheckoutBusy(false);
    }
  }

  const queuedRenewals = currentData?.queuedRenewals || [];
  const { memberships, pagination } = historyData;

  return (
    <>
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-6">
        <SectionHeading
          eyebrow="Member Dashboard"
          title="MY"
          highlight="MEMBERSHIP"
          subtitle="Track your active subscription, scheduled renewals, and complete membership history."
          as="h1"
          size="lg"
        />
      </header>

      {loading ? (
        <Loading label="Loading membership status..." />
      ) : error ? (
        <div className="bg-surface-card border border-error/40 rounded-md p-8 flex flex-col items-start gap-4">
          <p className="font-body text-body-md text-on-surface">{error}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => loadMembershipData(page)}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <MembershipSummaryCard membershipData={currentData} hideAction />

          {queuedRenewals.length > 0 ? (
            <section className="bg-surface-card border border-outline rounded-md p-6 flex flex-col gap-4">
              <div className="flex items-center gap-2 text-primary">
                <CalendarClock className="w-5 h-5" aria-hidden="true" />
                <h2 className="font-headline text-headline-sm uppercase text-on-surface">
                  Queued Renewals
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {queuedRenewals.map((item) => {
                  const sourceStatus =
                    item.source === 'admin_grant' || item.isManualGrant
                      ? 'admin_grant'
                      : 'razorpay';
                  return (
                    <div
                      key={item.id}
                      className="bg-surface-secondary border border-outline rounded p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <p className="font-title text-title-md text-on-surface">
                          {item.plan?.name || 'Membership Plan'}
                        </p>
                        <p className="font-body text-body-sm text-on-surface-muted tabular-nums mt-0.5">
                          {formatDate(item.startDate)} – {formatDate(item.endDate)}
                          {item.plan?.durationDays ? ` • ${item.plan.durationDays} Days` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={sourceStatus} compact />
                        <StatusBadge status={item.effectiveStatus} compact />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </>
      )}

      {/* Slug-resolved Plan Checkout (Integrated into /dashboard/membership?plan=<slug>) */}
      {unknownPlanSelected ? (
        <div className="bg-surface-card border border-warning/40 rounded-md p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Info className="w-5 h-5 text-warning shrink-0" aria-hidden="true" />
            <p className="font-body text-body-sm text-on-surface">
              The selected plan (<span className="text-warning">{selectedSlug}</span>) was not found or is currently inactive. Choose from the active plans below.
            </p>
          </div>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => setSearchParams({})}
          >
            Dismiss
          </Button>
        </div>
      ) : null}

      {selectedPlan ? (
        <section className="bg-surface-card border border-primary/50 rounded-md p-6 md:p-8 flex flex-col gap-6 shadow-[0_0_24px_rgba(182,255,0,0.08)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-4">
            <div>
              <p className="font-label text-label-md uppercase text-primary">
                Checkout Summary
              </p>
              <h2 className="font-headline text-headline-md uppercase text-on-surface mt-1">
                {selectedPlan.name} — {formatINR(selectedPlan.price)}
              </h2>
              <p className="font-body text-body-sm text-on-surface-muted">
                {selectedPlan.durationLabel} ({selectedPlan.durationDays} days)
                {currentData?.status === 'active'
                  ? ' • Extends seamlessly after current expiry'
                  : ''}
              </p>
            </div>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              disabled={checkoutBusy}
              onClick={() => setSearchParams({})}
            >
              Clear Selection
            </Button>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(selectedPlan.features || []).map((feature) => (
              <li
                key={feature}
                className="flex items-center gap-2.5 font-body text-body-sm text-on-surface"
              >
                <CheckCircle2
                  className="w-4 h-4 text-primary shrink-0"
                  aria-hidden="true"
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>

          {checkoutBanner ? (
            <div
              className={`rounded border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                checkoutBanner.tone === 'warning'
                  ? 'bg-warning/10 border-warning/40 text-warning'
                  : 'bg-error/10 border-error/40 text-error'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="font-body text-body-sm text-on-surface">
                  {checkoutBanner.message}
                </p>
              </div>
              {checkoutBanner.allowResetKey ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    rotateAttemptKey(selectedPlan.slug);
                    setCheckoutBanner(null);
                  }}
                >
                  Start New Attempt
                </Button>
              ) : null}
            </div>
          ) : null}

          <div className="bg-surface-secondary border border-outline rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="w-5 h-5 text-primary shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="font-body text-body-sm text-on-surface-muted">
                Secured via Razorpay. Your membership activates only after server-side signature and capture verification.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="lg"
              leftIcon={CreditCard}
              loading={checkoutBusy}
              onClick={handleProceedToPay}
            >
              Proceed to Pay {formatINR(selectedPlan.price)}
            </Button>
          </div>
        </section>
      ) : null}

      {/* Available Plans */}
      <section className="flex flex-col gap-5">
        <div>
          <h2 className="font-headline text-headline-md uppercase text-on-surface">
            Available Membership Plans
          </h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            Select a plan below to purchase or queue a renewal after your current expiry date.
          </p>
        </div>

        {plansLoading ? (
          <Loading label="Loading plans..." />
        ) : plansError ? (
          <div className="bg-surface-card border border-error/40 rounded-md p-6 flex items-center justify-between gap-4">
            <p className="font-body text-body-sm text-on-surface">{plansError}</p>
            <Button type="button" variant="secondary" size="sm" onClick={refetchPlans}>
              Retry
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
            {plans.map((plan) => (
              <PlanCard
                key={plan.id || plan.slug}
                plan={plan}
                compact
                actionTo={`/dashboard/membership?plan=${plan.slug}`}
                actionLabel={
                  selectedSlug === plan.slug
                    ? 'Selected'
                    : currentData?.status === 'active'
                      ? 'Renew With Plan'
                      : 'Choose Plan'
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* Membership History Table */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-headline text-headline-md uppercase text-on-surface">
            Membership History
          </h2>
          <span className="font-label text-label-md text-on-surface-muted tabular-nums">
            Total: {pagination.total}
          </span>
        </div>

        <div className="w-full overflow-x-auto bg-surface-card border border-outline rounded-md">
          {memberships.length === 0 ? (
            <div className="p-8 text-center">
              <p className="font-body text-body-md text-on-surface-muted">
                No membership records found for your account yet.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-secondary border-b border-outline">
                <tr>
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
                    Source
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Start Date
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Expiry Date
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Remaining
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
                {memberships.map((record) => {
                  const sourceStatus =
                    record.source === 'admin_grant' || record.isManualGrant
                      ? 'admin_grant'
                      : 'razorpay';
                  return (
                    <tr
                      key={record.id}
                      className="hover:bg-surface-secondary/40 transition-colors"
                    >
                      <td className="px-5 py-4 font-body text-body-md text-on-surface">
                        <div>{record.plan?.name || 'Membership Plan'}</div>
                        {record.plan?.durationDays ? (
                          <div className="text-label-sm text-on-surface-muted tabular-nums">
                            {record.plan.durationDays} Days
                          </div>
                        ) : null}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={sourceStatus} compact />
                      </td>
                      <td className="px-5 py-4 font-body text-body-md text-on-surface-muted tabular-nums">
                        {formatDate(record.startDate)}
                      </td>
                      <td className="px-5 py-4 font-body text-body-md text-on-surface-muted tabular-nums">
                        {formatDate(record.endDate)}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={record.effectiveStatus} compact />
                      </td>
                      <td className="px-5 py-4 font-body text-body-md text-on-surface tabular-nums">
                        {record.effectiveStatus === 'scheduled'
                          ? `Starts in ${formatRemainingDays(record.startsInDays)}`
                          : formatRemainingDays(record.remainingDays)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          leftIcon={Eye}
                          aria-label={`View membership ${record.plan?.name || 'record'}`}
                          onClick={() => setSelectedMembership(record)}
                        >
                          View
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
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

      <CustomerMembershipDetailModal
        membership={selectedMembership}
        onClose={() => setSelectedMembership(null)}
      />
    </>
  );
}
