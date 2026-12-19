import { useEffect, useState } from 'react';
import { Phone, ShieldAlert, User as UserIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import AdminModal from './AdminModal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Loading from '../ui/Loading';
import StatusBadge from '../ui/StatusBadge';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import { validateUserUpdateForm } from '../../utils/adminValidators';
import { formatDate, formatINR, formatRemainingDays } from '../../utils/formatters';

export default function UserDetailModal({
  userId,
  currentAdminId,
  onClose,
  onUserChanged,
  onRequestDelete,
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [details, setDetails] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '' });
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;

    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await adminService.getUserDetails(userId);
        if (!active) return;
        setDetails(res);
        setForm({
          name: res.user?.name || '',
          phone: res.user?.phone || '',
        });
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load user details.'));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [userId]);

  const user = details?.user || null;
  const isSelf = Boolean(user && user.id === currentAdminId);

  async function handleSaveProfile(event) {
    event.preventDefault();
    if (!user || saving) return;

    const validationErrors = validateUserUpdateForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setFormErrors(validationErrors);
      return;
    }

    setSaving(true);
    try {
      const res = await adminService.updateUser(user.id, {
        name: form.name.trim(),
        phone: form.phone.trim(),
      });
      toast.success('User profile updated.');
      setDetails((prev) => ({ ...prev, user: res.user }));
      onUserChanged?.();
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Unable to update user profile.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive() {
    if (!user || saving || isSelf) return;
    setSaving(true);
    try {
      const res = await adminService.updateUser(user.id, {
        isActive: !user.isActive,
      });
      toast.success(
        res.user.isActive ? 'User account activated.' : 'User account suspended.'
      );
      setDetails((prev) => ({ ...prev, user: res.user }));
      onUserChanged?.();
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Unable to update user status.'));
    } finally {
      setSaving(false);
    }
  }

  const membershipSummary = details?.membershipSummary;
  const memberships = details?.memberships || [];
  const payments = details?.payments || [];

  return (
    <AdminModal
      open={Boolean(userId)}
      onClose={onClose}
      title={user ? `Manage User: ${user.name}` : 'User Details'}
      subtitle={user ? `${user.email} • Joined ${formatDate(user.createdAt)}` : ''}
      maxWidthClass="max-w-3xl"
      disableClose={saving}
      footer={
        user ? (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onClose}
              disabled={saving}
            >
              Close
            </Button>
            {!isSelf ? (
              <>
                <Button
                  type="button"
                  variant={user.isActive ? 'outline' : 'primary'}
                  size="sm"
                  loading={saving}
                  onClick={handleToggleActive}
                >
                  {user.isActive ? 'Suspend Account' : 'Activate Account'}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  disabled={saving}
                  onClick={() => onRequestDelete?.(user)}
                >
                  Delete / Deactivate
                </Button>
              </>
            ) : null}
          </>
        ) : null
      }
    >
      {loading ? (
        <Loading label="Loading user account..." />
      ) : error ? (
        <p className="font-body text-body-md text-error">{error}</p>
      ) : user ? (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge status={user.role} compact />
            <StatusBadge
              status={user.isActive ? 'active' : 'suspended'}
              compact
            />
            {isSelf ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-secondary border border-outline font-label text-label-sm text-primary uppercase">
                <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                Current Admin Session (Self-lockout protected)
              </span>
            ) : null}
          </div>

          <form
            onSubmit={handleSaveProfile}
            noValidate
            className="bg-surface-secondary border border-outline rounded-md p-5 flex flex-col gap-4"
          >
            <h3 className="font-title text-title-md text-on-surface">
              Account Profile (Role Immutable)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Full Name"
                icon={UserIcon}
                value={form.name}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, name: e.target.value }));
                  if (formErrors.name) {
                    setFormErrors((prev) => ({ ...prev, name: '' }));
                  }
                }}
                error={formErrors.name}
                inputClassName="bg-surface-card"
              />
              <Input
                label="Phone Number"
                icon={Phone}
                value={form.phone}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, phone: e.target.value }));
                  if (formErrors.phone) {
                    setFormErrors((prev) => ({ ...prev, phone: '' }));
                  }
                }}
                error={formErrors.phone}
                inputClassName="bg-surface-card"
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm" loading={saving}>
                Save Changes
              </Button>
            </div>
          </form>

          {/* Current Coverage Snapshot */}
          <div className="bg-surface-secondary border border-outline rounded-md p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-title text-title-md text-on-surface">
                Membership Coverage Summary
              </h3>
              <StatusBadge
                status={membershipSummary?.status || 'none'}
                isExpiringSoon={Boolean(membershipSummary?.coverage?.isExpiringSoon)}
                compact
              />
            </div>
            {membershipSummary?.membership ? (
              <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                Current: <strong className="text-on-surface">{membershipSummary.membership.plan?.name || 'Plan'}</strong>{' '}
                ({formatDate(membershipSummary.coverage?.startDate)} – {formatDate(membershipSummary.coverage?.endDate)}) •{' '}
                {formatRemainingDays(membershipSummary.coverage?.remainingDays)} remaining
              </p>
            ) : (
              <p className="font-body text-body-sm text-on-surface-muted">
                No active or scheduled membership coverage.
              </p>
            )}
          </div>

          {/* Memberships & Payments Summary Lists */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-surface-secondary border border-outline rounded-md p-4 flex flex-col gap-3">
              <h4 className="font-label text-label-md uppercase text-on-surface-muted">
                Memberships ({memberships.length})
              </h4>
              {memberships.length === 0 ? (
                <p className="font-body text-body-sm text-on-surface-muted">
                  None recorded.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5 max-h-48 overflow-y-auto">
                  {memberships.map((m) => (
                    <li
                      key={m.id}
                      className="p-3 rounded bg-surface-card border border-outline flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-body text-body-sm text-on-surface font-medium">
                          {m.plan?.name || 'Plan'}
                        </span>
                        <StatusBadge
                          status={m.effectiveStatus || m.status}
                          compact
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-label-sm text-on-surface-muted tabular-nums">
                        <span>
                          {formatDate(m.startDate)} – {formatDate(m.endDate)}
                        </span>
                        <span>{m.isManualGrant ? 'Admin Grant' : 'Razorpay'}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-surface-secondary border border-outline rounded-md p-4 flex flex-col gap-3">
              <h4 className="font-label text-label-md uppercase text-on-surface-muted">
                Payments ({payments.length})
              </h4>
              {payments.length === 0 ? (
                <p className="font-body text-body-sm text-on-surface-muted">
                  No payment attempts recorded.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5 max-h-48 overflow-y-auto">
                  {payments.map((p) => (
                    <li
                      key={p.id}
                      className="p-3 rounded bg-surface-card border border-outline flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-body text-body-sm text-on-surface font-semibold tabular-nums">
                          {formatINR(p.amount)}
                        </span>
                        <StatusBadge status={p.status} compact />
                      </div>
                      <div className="text-label-sm text-on-surface-muted tabular-nums truncate">
                        {p.razorpayPaymentId || p.razorpayOrderId || p.receipt || '—'}
                      </div>
                      <div className="text-label-sm text-on-surface-muted tabular-nums">
                        {formatDate(p.paidAt || p.createdAt)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </AdminModal>
  );
}
