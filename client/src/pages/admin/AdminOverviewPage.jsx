import { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  CreditCard,
  IndianRupee,
  Receipt,
  Users,
} from 'lucide-react';
import SectionHeading from '../../components/common/SectionHeading';
import AdminKpiCard from '../../components/admin/AdminKpiCard';
import { AdminErrorBanner } from '../../components/admin/AdminStateBlocks';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import StatusBadge from '../../components/ui/StatusBadge';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import { formatDate, formatINR } from '../../utils/formatters';

export default function AdminOverviewPage() {
  const [stats, setStats] = useState(null);
  const [recentRegistrations, setRecentRegistrations] = useState([]);
  const [recentTransactions, setRecentTransactions] = useState([]);
  const [recentMemberships, setRecentMemberships] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, membershipsRes] = await Promise.all([
        adminService.getStats(),
        adminService.listMemberships({ page: 1, limit: 5 }),
      ]);
      setStats(statsRes.stats || {});
      setRecentRegistrations(statsRes.recentRegistrations || []);
      setRecentTransactions(statsRes.recentTransactions || []);
      setRecentMemberships(membershipsRes.memberships || []);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load admin overview.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  if (loading) {
    return <Loading label="Loading club operations..." />;
  }

  if (error) {
    return <AdminErrorBanner message={error} onRetry={loadOverview} />;
  }

  return (
    <>
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-6">
        <SectionHeading
          eyebrow="Club Operations"
          title="ADMIN"
          highlight="CONSOLE"
          subtitle="Live club metrics, verified Razorpay revenue, member registrations, and subscription activity."
          as="h1"
          size="lg"
        />
        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <Button to="/admin/memberships" variant="primary" size="md">
            Manage Memberships
          </Button>
          <Button to="/admin/users" variant="secondary" size="md">
            View Users
          </Button>
        </div>
      </header>

      {/* 4 Primary KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch">
        <AdminKpiCard
          label="Total Users"
          value={stats?.totalUsers ?? 0}
          subtext={`${stats?.activeUsers ?? 0} active accounts`}
          icon={Users}
          subtextTone="primary"
        />
        <AdminKpiCard
          label="Active Memberships"
          value={stats?.activeMemberships ?? 0}
          subtext={`${stats?.scheduledMemberships ?? 0} scheduled • ${stats?.expiredMemberships ?? 0} expired`}
          icon={BadgeCheck}
          highlight
        />
        <AdminKpiCard
          label="Total Revenue"
          value={formatINR(stats?.totalRevenue ?? 0)}
          subtext="Verified Razorpay payments only"
          icon={IndianRupee}
          subtextTone="primary"
        />
        <AdminKpiCard
          label="Successful Payments"
          value={stats?.totalSuccessfulPayments ?? 0}
          subtext={`${stats?.cancelledMemberships ?? 0} cancelled memberships`}
          icon={Receipt}
        />
      </section>

      {/* Recent Registrations & Recent Membership Activity */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-8 items-start">
        <article className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-headline text-headline-md uppercase text-on-surface">
              Recent Registrations
            </h2>
            <Button to="/admin/users" variant="tertiary" size="sm">
              All Users
            </Button>
          </div>

          <div className="w-full overflow-x-auto bg-surface-card border border-outline rounded-md">
            {recentRegistrations.length === 0 ? (
              <p className="p-6 font-body text-body-sm text-on-surface-muted">
                No registered users found yet.
              </p>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-secondary border-b border-outline">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                      Member
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                      Joined
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline">
                  {recentRegistrations.map((member) => (
                    <tr key={member.id}>
                      <td className="px-4 py-3.5">
                        <p className="font-body text-body-md text-on-surface font-medium">
                          {member.name}
                        </p>
                        <p className="font-body text-body-sm text-on-surface-muted">
                          {member.email}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-body text-body-sm text-on-surface-muted tabular-nums">
                        {formatDate(member.createdAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge
                          status={member.isActive ? 'active' : 'suspended'}
                          compact
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </article>

        <article className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-headline text-headline-md uppercase text-on-surface">
              Recent Membership Activity
            </h2>
            <Button to="/admin/memberships" variant="tertiary" size="sm">
              All Memberships
            </Button>
          </div>

          <div className="w-full overflow-x-auto bg-surface-card border border-outline rounded-md">
            {recentMemberships.length === 0 ? (
              <p className="p-6 font-body text-body-sm text-on-surface-muted">
                No membership records created yet.
              </p>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-secondary border-b border-outline">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                      Member
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                      Plan / Source
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline">
                  {recentMemberships.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3.5">
                        <p className="font-body text-body-md text-on-surface font-medium">
                          {item.user?.name || 'Member'}
                        </p>
                        <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                          Ends {formatDate(item.endDate)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-body text-body-md text-on-surface">
                          {item.plan?.name || 'Membership'}
                        </p>
                        <StatusBadge
                          status={item.isManualGrant ? 'admin_grant' : 'razorpay'}
                          compact
                          className="mt-1"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge
                          status={item.effectiveStatus || item.status}
                          compact
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </article>
      </section>

      {/* Recent Verified / Recorded Transactions */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-primary" aria-hidden="true" />
            <h2 className="font-headline text-headline-md uppercase text-on-surface">
              Recent Club Payments
            </h2>
          </div>
          <Button to="/admin/payments" variant="tertiary" size="sm">
            Payment Ledger
          </Button>
        </div>

        <div className="w-full overflow-x-auto bg-surface-card border border-outline rounded-md">
          {recentTransactions.length === 0 ? (
            <p className="p-6 font-body text-body-sm text-on-surface-muted">
              No payment transactions recorded yet.
            </p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-secondary border-b border-outline">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Receipt / Order
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Member
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Plan
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Date
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted text-right">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {recentTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="px-5 py-4 font-body text-body-sm text-on-surface tabular-nums">
                      <div>{tx.razorpayPaymentId || tx.razorpayOrderId || tx.receipt || '—'}</div>
                      {tx.receipt ? (
                        <div className="text-label-sm text-on-surface-muted">
                          {tx.receipt}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-body text-body-md text-on-surface">
                        {tx.user?.name || 'Member'}
                      </p>
                      <p className="font-body text-body-sm text-on-surface-muted">
                        {tx.user?.email || '—'}
                      </p>
                    </td>
                    <td className="px-5 py-4 font-body text-body-md text-on-surface">
                      {tx.plan?.name || tx.planSnapshot?.name || 'Plan'}
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge status={tx.status} compact />
                    </td>
                    <td className="px-5 py-4 font-body text-body-md text-on-surface-muted tabular-nums">
                      {formatDate(tx.paidAt || tx.createdAt)}
                    </td>
                    <td
                      className={`px-5 py-4 font-body text-body-md font-semibold text-right tabular-nums ${
                        tx.status === 'paid' ? 'text-primary' : 'text-on-surface'
                      }`}
                    >
                      {formatINR(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  );
}
