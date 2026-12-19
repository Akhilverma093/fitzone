import { useEffect, useState } from 'react';
import { History, Lock, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import AdminModal from './AdminModal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Loading from '../ui/Loading';
import StatusBadge from '../ui/StatusBadge';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import { validateMembershipUpdateForm } from '../../utils/adminValidators';
import { formatDate, formatDateTime } from '../../utils/formatters';

export default function MembershipManageModal({
  membershipId,
  onClose,
  onUpdated,
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [membership, setMembership] = useState(null);

  const [extendDays, setExtendDays] = useState('');
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [formErrors, setFormErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!membershipId) return undefined;
    let active = true;

    async function load() {
      setLoading(true);
      setError('');
      setApiError('');
      setFormErrors({});
      setExtendDays('');
      setEndDate('');
      try {
        const res = await adminService.getMembershipById(membershipId);
        if (!active) return;
        setMembership(res.membership);
        setNotes(res.membership?.notes || '');
      } catch (err) {
        if (active) {
          setError(
            extractApiErrorMessage(err, 'Unable to load membership details.')
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [membershipId]);

  const isRazorpay = Boolean(
    membership && (membership.source === 'razorpay' || membership.paymentId)
  );
  const derivedStatus = membership?.effectiveStatus || membership?.status || 'none';
  const isCancelled = derivedStatus === 'cancelled';
  const isExpired = derivedStatus === 'expired';
  const canCancel = Boolean(
    membership && (derivedStatus === 'active' || derivedStatus === 'scheduled')
  );
  const canReactivate = Boolean(
    membership && !isRazorpay && (isCancelled || isExpired)
  );
  const canEditDates = Boolean(membership && !isRazorpay);

  async function submitUpdate(payload, successMessage) {
    if (!membership || saving) return;
    setSaving(true);
    setApiError('');
    try {
      const res = await adminService.updateMembership(membership.id, payload);
      setMembership(res.membership);
      setExtendDays('');
      setEndDate('');
      toast.success(successMessage);
      onUpdated?.();
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Membership update rejected.');
      setApiError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  function handleSaveLifecycle(event) {
    event.preventDefault();
    if (!membership || saving) return;

    const validationErrors = validateMembershipUpdateForm({
      extendDays,
      endDate,
      notes,
      currentStartDate: membership.startDate,
    });
    if (Object.keys(validationErrors).length > 0) {
      setFormErrors(validationErrors);
      return;
    }

    const payload = {};
    if (canEditDates && extendDays.trim() !== '') {
      payload.extendDays = Number(extendDays.trim());
    }
    if (canEditDates && endDate.trim() !== '') {
      payload.endDate = endDate.trim();
    }
    if (notes.trim() !== (membership.notes || '')) {
      payload.notes = notes.trim();
    }

    if (Object.keys(payload).length === 0) {
      setFormErrors({ notes: 'Change extension days, expiry date, or notes first.' });
      return;
    }

    submitUpdate(payload, 'Membership updated and audit trail recorded.');
  }

  return (
    <AdminModal
      open={Boolean(membershipId)}
      onClose={onClose}
      title="Membership Lifecycle & Audit Trail"
      subtitle={
        membership
          ? `${membership.user?.name || 'Member'} • ${membership.plan?.name || 'Plan'}`
          : ''
      }
      maxWidthClass="max-w-3xl"
      disableClose={saving}
      footer={
        membership ? (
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
            {canCancel ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                loading={saving}
                onClick={() =>
                  submitUpdate(
                    {
                      status: 'cancelled',
                      notes: notes.trim() || 'Cancelled by admin',
                    },
                    'Membership cancelled.'
                  )
                }
              >
                Cancel Membership
              </Button>
            ) : null}
            {canReactivate ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={saving}
                onClick={() => {
                  const validationErrors = validateMembershipUpdateForm({
                    extendDays,
                    endDate,
                    notes,
                    currentStartDate: membership.startDate,
                  });
                  if (Object.keys(validationErrors).length > 0) {
                    setFormErrors(validationErrors);
                    return;
                  }
                  const payload = {
                    status: 'active',
                    ...(extendDays.trim() ? { extendDays: Number(extendDays.trim()) } : {}),
                    ...(endDate.trim() ? { endDate: endDate.trim() } : {}),
                    notes: notes.trim() || 'Reactivated manual admin grant',
                  };
                  submitUpdate(payload, 'Manual membership reactivated.');
                }}
              >
                Reactivate Grant
              </Button>
            ) : null}
            <Button
              type="submit"
              form="membership-manage-form"
              variant="primary"
              size="sm"
              loading={saving}
            >
              Save Changes
            </Button>
          </>
        ) : null
      }
    >
      {loading ? (
        <Loading label="Loading membership details..." />
      ) : error ? (
        <p className="font-body text-body-md text-error">{error}</p>
      ) : membership ? (
        <div className="flex flex-col gap-6">
          {/* Header Badges & Key Dates */}
          <div className="bg-surface-secondary border border-outline rounded-md p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <StatusBadge status={derivedStatus} compact />
                <StatusBadge
                  status={isRazorpay ? 'razorpay' : 'admin_grant'}
                  compact
                />
              </div>
              <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                {formatDate(membership.startDate)} → {formatDate(membership.endDate)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-body-sm">
              <div>
                <p className="text-on-surface-muted text-label-sm uppercase">Member</p>
                <p className="text-on-surface font-medium">{membership.user?.name || '—'}</p>
                <p className="text-on-surface-muted">{membership.user?.email || '—'}</p>
              </div>
              <div>
                <p className="text-on-surface-muted text-label-sm uppercase">Source / Payment</p>
                <p className="text-on-surface">
                  {isRazorpay ? 'Verified Razorpay Payment' : 'Manual Admin Grant'}
                </p>
                <p className="text-on-surface-muted tabular-nums">
                  {membership.paymentId
                    ? `Payment Ref: ${membership.paymentId}`
                    : membership.grantedByUser
                      ? `Granted by ${membership.grantedByUser.email}`
                      : 'No Razorpay charge'}
                </p>
              </div>
              <div>
                <p className="text-on-surface-muted text-label-sm uppercase">Plan Terms</p>
                <p className="text-on-surface">{membership.plan?.name || 'Plan'}</p>
                <p className="text-on-surface-muted tabular-nums">
                  {membership.plan?.durationDays || '—'} Days
                </p>
              </div>
            </div>
          </div>

          {isRazorpay ? (
            <div className="bg-primary-container/40 border border-primary/40 rounded-md p-4 flex items-start gap-3">
              <Lock className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
              <div className="font-body text-body-sm text-on-surface-muted">
                <p className="text-on-surface font-medium">
                  Razorpay Financial Record Immutability
                </p>
                <p className="mt-1">
                  Razorpay-paid memberships cannot be extended or reactivated directly. Only active/scheduled cancellation and audit notes are permitted here. Use{' '}
                  <strong className="text-primary">Grant Membership</strong> to issue a separate manual admin grant.
                </p>
              </div>
            </div>
          ) : (
            <div className="bg-surface-secondary border border-outline rounded-md p-4 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
              <p className="font-body text-body-sm text-on-surface-muted">
                Admin-granted membership: extensions and reactivations are validated transactionally against overlapping active or queued periods.
              </p>
            </div>
          )}

          {apiError ? (
            <div className="bg-error/10 border border-error/40 rounded-md p-3.5 font-body text-body-sm text-error">
              {apiError}
            </div>
          ) : null}

          <form
            id="membership-manage-form"
            onSubmit={handleSaveLifecycle}
            noValidate
            className="bg-surface-secondary border border-outline rounded-md p-5 flex flex-col gap-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Extend By Days"
                type="number"
                min={1}
                max={3650}
                disabled={!canEditDates}
                placeholder={canEditDates ? 'e.g. 15' : 'Disabled for Razorpay records'}
                value={extendDays}
                onChange={(e) => {
                  setExtendDays(e.target.value);
                  if (e.target.value) setEndDate('');
                  setFormErrors((prev) => ({ ...prev, extendDays: '', endDate: '' }));
                }}
                error={formErrors.extendDays}
                inputClassName="bg-surface-card disabled:opacity-50"
              />

              <Input
                label="Or Set Expiry Date (YYYY-MM-DD)"
                type="date"
                disabled={!canEditDates}
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  if (e.target.value) setExtendDays('');
                  setFormErrors((prev) => ({ ...prev, endDate: '', extendDays: '' }));
                }}
                error={formErrors.endDate}
                inputClassName="bg-surface-card disabled:opacity-50"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="manage-notes" className="font-label text-label-md text-on-surface">
                Audit Notes
              </label>
              <textarea
                id="manage-notes"
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  if (formErrors.notes) {
                    setFormErrors((prev) => ({ ...prev, notes: '' }));
                  }
                }}
                placeholder="Document reason for extension, cancellation, or note update..."
                className="w-full rounded bg-surface-card border border-outline px-4 py-2.5 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
              {formErrors.notes ? (
                <p className="font-body text-body-sm text-error">{formErrors.notes}</p>
              ) : null}
            </div>
          </form>

          {/* Audit Trail Timeline */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-primary" aria-hidden="true" />
              <h3 className="font-label text-label-md uppercase text-on-surface-muted">
                Audit Trail ({membership.auditTrail?.length || 0})
              </h3>
            </div>

            {!membership.auditTrail?.length ? (
              <p className="font-body text-body-sm text-on-surface-muted">
                No admin audit entries recorded on this membership.
              </p>
            ) : (
              <ul className="flex flex-col gap-2 max-h-56 overflow-y-auto">
                {[...membership.auditTrail].reverse().map((entry, idx) => (
                  <li
                    key={entry.id || `${entry.action}-${idx}`}
                    className="p-3.5 rounded bg-surface-secondary border border-outline flex flex-col gap-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-label text-label-md uppercase text-primary">
                        {entry.action}
                      </span>
                      <span className="font-body text-label-sm text-on-surface-muted tabular-nums">
                        {formatDateTime(entry.at)}
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-on-surface">
                      {entry.note || 'No note provided'}
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-label-sm text-on-surface-muted tabular-nums">
                      <span>Actor: {entry.actorEmail || entry.actorId || 'System'}</span>
                      {entry.previousStatus && entry.newStatus ? (
                        <span>
                          Status: {entry.previousStatus} → {entry.newStatus}
                        </span>
                      ) : null}
                      {entry.newEndDate ? (
                        <span>
                          Expiry: {entry.previousEndDate ? `${formatDate(entry.previousEndDate)} → ` : ''}
                          {formatDate(entry.newEndDate)}
                        </span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </AdminModal>
  );
}
