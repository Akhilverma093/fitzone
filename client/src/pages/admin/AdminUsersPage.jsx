import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Search, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import SectionHeading from '../../components/common/SectionHeading';
import AdminModal from '../../components/admin/AdminModal';
import AdminPagination from '../../components/admin/AdminPagination';
import {
  AdminEmptyState,
  AdminErrorBanner,
} from '../../components/admin/AdminStateBlocks';
import UserDetailModal from '../../components/admin/UserDetailModal';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import StatusBadge from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import { formatDate } from '../../utils/formatters';

export default function AdminUsersPage() {
  const { user: currentAdmin } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 300);
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionBusyId, setActionBusyId] = useState('');

  const [selectedUserId, setSelectedUserId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminService.listUsers({
        search: debouncedSearch,
        role: roleFilter,
        isActive: statusFilter,
        page,
        limit: 10,
      });
      setUsers(data.users || []);
      setPagination(
        data.pagination || { page, limit: 10, total: 0, totalPages: 1 }
      );
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load users list.'));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, roleFilter, statusFilter, page]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleQuickToggleStatus(targetUser) {
    if (!targetUser || actionBusyId || targetUser.id === currentAdmin?.id) return;
    setActionBusyId(targetUser.id);
    try {
      const res = await adminService.updateUser(targetUser.id, {
        isActive: !targetUser.isActive,
      });
      toast.success(
        res.user.isActive
          ? `${res.user.name} activated.`
          : `${res.user.name} suspended.`
      );
      await loadUsers();
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Unable to update account status.'));
    } finally {
      setActionBusyId('');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await adminService.deleteUser(deleteTarget.id);
      toast.success(
        res.message ||
          (res.action === 'deactivated'
            ? 'Account safely deactivated to preserve historical records.'
            : 'User account permanently deleted.')
      );
      setDeleteTarget(null);
      if (selectedUserId === deleteTarget.id) {
        setSelectedUserId(null);
      }
      await loadUsers();
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Unable to process user deletion.'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-6">
        <SectionHeading
          eyebrow="Admin Console"
          title="USER"
          highlight="MANAGEMENT"
          subtitle="Search, inspect, suspend/activate, and safely remove member accounts."
          as="h1"
          size="lg"
        />
        <span className="font-label text-label-md text-on-surface-muted tabular-nums">
          Matching Accounts: {pagination.total}
        </span>
      </header>

      {/* Search & Filters */}
      <section className="bg-surface-card border border-outline rounded-md p-4 flex flex-col md:flex-row gap-4 items-stretch md:items-center">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-on-surface-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search users by name or email"
            placeholder="Search by name or email..."
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
            className="w-full rounded bg-surface-secondary border border-outline pl-10 pr-4 py-2.5 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap sm:flex-nowrap gap-3">
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="rounded bg-surface-secondary border border-outline px-3.5 py-2.5 text-body-sm text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          >
            <option value="all">All Roles</option>
            <option value="user">Members Only</option>
            <option value="admin">Admins Only</option>
          </select>

          <select
            aria-label="Filter by account status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="rounded bg-surface-secondary border border-outline px-3.5 py-2.5 text-body-sm text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="true">Active Only</option>
            <option value="false">Suspended Only</option>
          </select>
        </div>
      </section>

      {loading ? (
        <Loading label="Loading users..." />
      ) : error ? (
        <AdminErrorBanner message={error} onRetry={loadUsers} />
      ) : users.length === 0 ? (
        <AdminEmptyState
          icon={Users}
          title="No Users Found"
          description="No accounts match the active search or status filters."
          action={
            searchInput || roleFilter !== 'all' || statusFilter !== 'all' ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchInput('');
                  setRoleFilter('all');
                  setStatusFilter('all');
                  setPage(1);
                }}
              >
                Reset Filters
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
                    User
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Phone
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Role
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted">
                    Joined
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-label text-label-md uppercase tracking-wider text-on-surface-muted text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {users.map((item) => {
                  const isSelf = item.id === currentAdmin?.id;
                  const isBusy = actionBusyId === item.id;
                  return (
                    <tr key={item.id}>
                      <td className="px-5 py-4">
                        <p className="font-body text-body-md text-on-surface font-medium">
                          {item.name}
                        </p>
                        <p className="font-body text-body-sm text-on-surface-muted">
                          {item.email}
                        </p>
                      </td>
                      <td className="px-5 py-4 font-body text-body-sm text-on-surface-muted tabular-nums">
                        {item.phone || '—'}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={item.role} compact />
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge
                          status={item.isActive ? 'active' : 'suspended'}
                          compact
                        />
                      </td>
                      <td className="px-5 py-4 font-body text-body-sm text-on-surface-muted tabular-nums">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="tertiary"
                            size="sm"
                            onClick={() => setSelectedUserId(item.id)}
                          >
                            Details
                          </Button>
                          {!isSelf ? (
                            <>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={isBusy}
                                disabled={Boolean(actionBusyId)}
                                onClick={() => handleQuickToggleStatus(item)}
                              >
                                {item.isActive ? 'Suspend' : 'Activate'}
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                disabled={Boolean(actionBusyId)}
                                onClick={() => setDeleteTarget(item)}
                              >
                                Delete
                              </Button>
                            </>
                          ) : (
                            <span className="font-label text-label-sm text-primary uppercase px-2">
                              You
                            </span>
                          )}
                        </div>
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

      <UserDetailModal
        userId={selectedUserId}
        currentAdminId={currentAdmin?.id}
        onClose={() => setSelectedUserId(null)}
        onUserChanged={loadUsers}
        onRequestDelete={(target) => setDeleteTarget(target)}
      />

      <AdminModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Confirm User Removal"
        subtitle={deleteTarget ? `${deleteTarget.name} (${deleteTarget.email})` : ''}
        maxWidthClass="max-w-lg"
        disableClose={deleting}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={deleting}
              onClick={handleConfirmDelete}
            >
              Confirm Action
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3 bg-warning/10 border border-warning/30 rounded-md p-4">
          <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex flex-col gap-2 font-body text-body-sm text-on-surface">
            <p>
              <strong>Permanent Deletion vs. Safe Deactivation:</strong>
            </p>
            <p className="text-on-surface-muted">
              If this account has <strong>no</strong> memberships, payment records, or admin audit actor references, it will be{' '}
              <strong className="text-error">permanently deleted</strong>.
            </p>
            <p className="text-on-surface-muted">
              If any membership, payment, or audit history exists, the backend will preserve financial and audit integrity by{' '}
              <strong className="text-warning">safely deactivating</strong> the account (<code>isActive: false</code>) instead.
            </p>
          </div>
        </div>
      </AdminModal>
    </>
  );
}
