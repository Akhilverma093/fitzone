import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Inbox,
  MessageSquare,
  Search,
} from 'lucide-react';
import SectionHeading from '../../components/common/SectionHeading';
import AdminKpiCard from '../../components/admin/AdminKpiCard';
import AdminPagination from '../../components/admin/AdminPagination';
import {
  AdminEmptyState,
  AdminErrorBanner,
} from '../../components/admin/AdminStateBlocks';
import EnquiryDetailModal from '../../components/admin/EnquiryDetailModal';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import StatusBadge from '../../components/ui/StatusBadge';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import { formatDate } from '../../utils/formatters';

const STATUS_TABS = [
  { value: 'all', label: 'All' },
  { value: 'new', label: 'New' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'archived', label: 'Archived' },
];

const NOTIFICATION_FILTERS = [
  { value: 'all', label: 'All Email Alerts' },
  { value: 'failed', label: 'Failed Alerts Only' },
  { value: 'sent', label: 'Email Sent' },
  { value: 'dev_fallback', label: 'Dev Fallback' },
  { value: 'pending', label: 'Pending' },
];

export default function AdminEnquiriesPage() {
  const [statusFilter, setStatusFilter] = useState('all');
  const [notificationFilter, setNotificationFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 300);
  const [page, setPage] = useState(1);

  const [enquiries, setEnquiries] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    new: 0,
    in_progress: 0,
    resolved: 0,
    archived: 0,
    failedNotifications: 0,
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedEnquiryId, setSelectedEnquiryId] = useState(null);

  const loadEnquiries = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminService.listEnquiries({
        status: statusFilter,
        notificationStatus: notificationFilter,
        search: debouncedSearch,
        page,
        limit: 10,
      });
      setEnquiries(data.enquiries || []);
      setSummary(
        data.summary || {
          total: 0,
          new: 0,
          in_progress: 0,
          resolved: 0,
          archived: 0,
          failedNotifications: 0,
        }
      );
      setPagination(
        data.pagination || { page, limit: 10, total: 0, totalPages: 1 }
      );
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load contact enquiries.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, notificationFilter, debouncedSearch, page]);

  useEffect(() => {
    loadEnquiries();
  }, [loadEnquiries]);

  const hasActiveFilters =
    statusFilter !== 'all' ||
    notificationFilter !== 'all' ||
    Boolean(searchInput.trim());

  function clearFilters() {
    setStatusFilter('all');
    setNotificationFilter('all');
    setSearchInput('');
    setPage(1);
  }

  return (
    <>
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-6">
        <SectionHeading
          eyebrow="Admin Console"
          title="CUSTOMER"
          highlight="ENQUIRIES"
          subtitle="Monitor visitor inquiries, spot failed admin email alerts, and track resolution progress."
          as="h1"
          size="lg"
        />
      </header>

      <section
        aria-label="Enquiry summary statistics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch"
      >
        <AdminKpiCard
          label="Total Enquiries"
          value={summary.total}
          subtext="All recorded visitor messages"
          icon={MessageSquare}
        />
        <AdminKpiCard
          label="New / Pending"
          value={summary.new}
          subtext={`${summary.in_progress} in progress`}
          icon={Inbox}
          highlight={summary.new > 0}
          subtextTone={summary.in_progress > 0 ? 'primary' : 'muted'}
        />
        <AdminKpiCard
          label="Resolved"
          value={summary.resolved}
          subtext={`${summary.archived} archived`}
          icon={CheckCircle2}
          subtextTone="primary"
        />
        <AdminKpiCard
          label="Failed Alerts"
          value={summary.failedNotifications}
          subtext={
            summary.failedNotifications > 0
              ? 'Email delivery failed — check details'
              : 'No email delivery failures'
          }
          icon={AlertTriangle}
          subtextTone={summary.failedNotifications > 0 ? 'error' : 'muted'}
        />
      </section>

      <section className="bg-surface-card border border-outline rounded-md p-4 flex flex-col gap-4">
        <div className="flex flex-col xl:flex-row gap-4 xl:items-center justify-between">
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Enquiry status filter"
          >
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

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full xl:w-auto">
            <select
              aria-label="Filter by notification status"
              value={notificationFilter}
              onChange={(e) => {
                setNotificationFilter(e.target.value);
                setPage(1);
              }}
              className="shrink-0 whitespace-nowrap rounded bg-surface-secondary border border-outline pl-3.5 pr-9 py-2.5 text-body-sm text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            >
              {NOTIFICATION_FILTERS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:flex-1 xl:w-64">
              <Search
                className="w-4 h-4 text-on-surface-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search enquiries by name, email, phone, or message"
                placeholder="Search name, email, or message..."
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded bg-surface-secondary border border-outline pl-10 pr-4 py-2.5 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <Loading label="Loading enquiries..." />
      ) : error ? (
        <AdminErrorBanner message={error} onRetry={loadEnquiries} />
      ) : enquiries.length === 0 ? (
        <AdminEmptyState
          icon={MessageSquare}
          title="No Enquiries Found"
          description={
            hasActiveFilters
              ? 'No contact enquiries match the current status, alert, or search filters.'
              : 'Visitor messages submitted through the Contact page will appear here.'
          }
          action={
            hasActiveFilters ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={clearFilters}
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
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Visitor
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Message
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted"
                  >
                    Submitted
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
                    Email Alert
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted text-right"
                  >
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {enquiries.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-surface-secondary/40 transition-colors"
                  >
                    <td className="px-5 py-4 align-top">
                      <p className="font-title text-title-md text-on-surface">
                        {item.name}
                      </p>
                      <p className="font-body text-body-sm text-on-surface-muted">
                        {item.email}
                      </p>
                      <p className="font-body text-label-sm text-on-surface-muted tabular-nums mt-0.5">
                        {item.phone}
                      </p>
                    </td>
                    <td className="px-5 py-4 align-top max-w-xs">
                      <p className="font-body text-body-sm text-on-surface line-clamp-2">
                        {item.message}
                      </p>
                      {item.adminNote ? (
                        <p className="font-body text-label-sm text-primary mt-1 truncate">
                          Note: {item.adminNote}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-5 py-4 align-top font-body text-body-sm text-on-surface-muted tabular-nums whitespace-nowrap">
                      {formatDate(item.createdAt)}
                    </td>
                    <td className="px-5 py-4 align-top">
                      <StatusBadge status={item.status} compact />
                    </td>
                    <td className="px-5 py-4 align-top">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={item.notificationStatus} compact />
                        {item.notificationStatus === 'failed' &&
                        item.notificationError ? (
                          <span className="font-body text-label-sm text-error max-w-[180px] truncate">
                            {item.notificationError}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-5 py-4 align-top text-right whitespace-nowrap">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={Eye}
                        aria-label={`Manage enquiry from ${item.name}`}
                        onClick={() => setSelectedEnquiryId(item.id)}
                      >
                        Manage
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <AdminPagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        </section>
      )}

      <EnquiryDetailModal
        enquiryId={selectedEnquiryId}
        onClose={() => setSelectedEnquiryId(null)}
        onUpdated={loadEnquiries}
      />
    </>
  );
}
