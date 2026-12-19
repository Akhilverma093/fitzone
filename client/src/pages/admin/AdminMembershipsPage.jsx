import { useCallback, useEffect, useState } from 'react';
import { CreditCard, Plus, Search } from 'lucide-react';
import SectionHeading from '../../components/common/SectionHeading';
import AdminPagination from '../../components/admin/AdminPagination';
import {
  AdminEmptyState,
  AdminErrorBanner,
} from '../../components/admin/AdminStateBlocks';
import MembershipGrantModal from '../../components/admin/MembershipGrantModal';
import MembershipManageModal from '../../components/admin/MembershipManageModal';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import StatusBadge from '../../components/ui/StatusBadge';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import { formatDate } from '../../utils/formatters';

const STATUS_TABS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'expired', label: 'Expired' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function AdminMembershipsPage() {
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 300);
  const [page, setPage] = useState(1);

  const [memberships, setMemberships] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [grantOpen, setGrantOpen] = useState(false);
  const [manageId, setManageId] = useState(null);

  const loadMemberships = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminService.listMemberships({
        status: statusFilter,
        search: debouncedSearch,
        page,
        limit: 10,
      });
      setMemberships(data.memberships || []);
      setPagination(
        data.pagination || { page, limit: 10, total: 0, totalPages: 1 }
      );
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load memberships.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedSearch, page]);

  useEffect(() => {
    loadMemberships();
  }, [loadMemberships]);

  return (
    <>
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-6">
        <SectionHeading
          eyebrow="Admin Console"
          title="MEMBERSHIP"
          highlight="MANAGEMENT"
          subtitle="Monitor active, scheduled, expired, and cancelled subscriptions; issue manual grants or manage lifecycle."
          as="h1"
          size="lg"
        />
        <Button
          type="button"
          variant="primary"
          size="md"
          leftIcon={Plus}
          onClick={() => setGrantOpen(true)}
          className="self-start sm:self-auto"
        >
          Grant Membership
        </Button>
      </header>

      {/* Filters & Search */}
      <section className="bg-surface-card border border-outline rounded-md p-4 flex flex-col lg:flex-row gap-4 lg:items-center justify-between">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Membership status filter">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatusFilter(tab.value);
                  setPage(1);
                }}
                className={`px-3.5 py-2 rounded font-label text-label-md uppercase transition-colors ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-secondary text-on-surface-muted border border-outline hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            className="w-4 h-4 text-on-surface-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search memberships by member name or email"
            placeholder="Search by member..."
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
            className="w-full rounded bg-surface-secondary border border-outline pl-10 pr-4 py-2 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          />
        </div>
      </section>

      {loading ? (
        <Loading label="Loading memberships..." />
      ) : error ? (
        <AdminErrorBanner message={error} onRetry={loadMemberships} />
      ) : memberships.length === 0 ? (
        <AdminEmptyState
          icon={CreditCard}
          title="No Memberships Found"
          description="No membership records match the current status or search filter."
          action={
            statusFilter !== 'all' || searchInput ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setStatusFilter('all');
                  setSearchInput('');
                  setPage(1);
                }}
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
                    Member
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Plan
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Source
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Start / Expiry
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {memberships.map((item) => {
                  const isRazorpay =
                    item.source === 'razorpay' || Boolean(item.paymentId);
                  return (
                    <tr key={item.id}>
                      <td className="px-5 py-4">
                        <p className="font-body text-body-md text-on-surface font-medium">
                          {item.user?.name || 'Member'}
                        </p>
                        <p className="font-body text-body-sm text-on-surface-muted">
                          {item.user?.email || '—'}
                        </p>
                      </td>
                      <td className="px-5 py-4 font-body text-body-md text-on-surface">
                        {item.plan?.name || 'Membership Plan'}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge
                          status={isRazorpay ? 'razorpay' : 'admin_grant'}
                          compact
                        />
                      </td>
                      <td className="px-5 py-4 font-body text-body-sm text-on-surface-muted tabular-nums">
                        <div>{formatDate(item.startDate)}</div>
                        <div>→ {formatDate(item.endDate)}</div>
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge
                          status={item.effectiveStatus || item.status}
                          compact
                        />
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Button
                          type="button"
                          variant="tertiary"
                          size="sm"
                          onClick={() => setManageId(item.id)}
                        >
                          Manage
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <AdminPagination pagination={pagination} onPageChange={setPage} />
        </section>
      )}

      <MembershipGrantModal
        open={grantOpen}
        onClose={() => setGrantOpen(false)}
        onGranted={() => {
          setPage(1);
          loadMemberships();
        }}
      />

      <MembershipManageModal
        membershipId={manageId}
        onClose={() => setManageId(null)}
        onUpdated={loadMemberships}
      />
    </>
  );
}
