import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import toast from 'react-hot-toast';
import AdminModal from './AdminModal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Loading from '../ui/Loading';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import { validateGrantMembershipForm } from '../../utils/adminValidators';
import { formatINR } from '../../utils/formatters';

export default function MembershipGrantModal({ open, onClose, onGranted }) {
  const [users, setUsers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [optionsError, setOptionsError] = useState('');

  const [form, setForm] = useState({
    userId: '',
    planId: '',
    startDate: '',
    notes: '',
  });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;

    async function loadOptions() {
      setLoadingOptions(true);
      setOptionsError('');
      setApiError('');
      setErrors({});
      try {
        const [usersRes, plansRes] = await Promise.all([
          adminService.listUsers({ isActive: 'true', limit: 100 }),
          adminService.listPlans(),
        ]);
        if (!active) return;
        const activeUsers = usersRes.users || [];
        const activePlans = (plansRes.plans || []).filter((p) => p.isActive);
        setUsers(activeUsers);
        setPlans(activePlans);
        setForm({
          userId: activeUsers[0]?.id || '',
          planId: activePlans[0]?.id || '',
          startDate: '',
          notes: '',
        });
      } catch (err) {
        if (active) {
          setOptionsError(
            extractApiErrorMessage(err, 'Unable to load members and active plans.')
          );
        }
      } finally {
        if (active) setLoadingOptions(false);
      }
    }

    loadOptions();
    return () => {
      active = false;
    };
  }, [open]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setApiError('');

    const validationErrors = validateGrantMembershipForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        userId: form.userId,
        planId: form.planId,
        ...(form.startDate.trim() ? { startDate: form.startDate.trim() } : {}),
        notes: form.notes.trim(),
      };
      const res = await adminService.grantMembership(payload);
      toast.success(
        res.isRenewal
          ? 'Queued manual membership grant created.'
          : 'Manual membership grant activated.'
      );
      onGranted?.();
      onClose();
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Unable to grant membership.');
      setApiError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const todayMin = new Date().toISOString().slice(0, 10);

  return (
    <AdminModal
      open={open}
      onClose={onClose}
      title="Grant Manual Membership"
      subtitle="Issue a complimentary or front-desk verified membership without bypassing Razorpay billing."
      maxWidthClass="max-w-xl"
      disableClose={submitting}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="grant-membership-form"
            variant="primary"
            size="sm"
            loading={submitting}
            disabled={loadingOptions || Boolean(optionsError) || !users.length || !plans.length}
          >
            Grant Membership
          </Button>
        </>
      }
    >
      {loadingOptions ? (
        <Loading label="Loading active members and plans..." />
      ) : optionsError ? (
        <p className="font-body text-body-md text-error">{optionsError}</p>
      ) : (
        <form
          id="grant-membership-form"
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-5"
        >
          <div className="bg-surface-secondary border border-outline rounded-md p-4 flex items-start gap-3">
            <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <p className="font-body text-body-sm text-on-surface-muted">
              Manual grants record <code className="text-on-surface">source: admin_grant</code> and{' '}
              <code className="text-on-surface">paymentId: null</code>. They never fabricate Razorpay payments or alter club revenue totals.
            </p>
          </div>

          {apiError ? (
            <div className="bg-error/10 border border-error/40 rounded-md p-3.5 font-body text-body-sm text-error">
              {apiError}
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="grant-user" className="font-label text-label-md text-on-surface">
              Active Member
            </label>
            <select
              id="grant-user"
              value={form.userId}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, userId: e.target.value }));
                if (errors.userId) setErrors((prev) => ({ ...prev, userId: '' }));
              }}
              className="w-full rounded bg-surface-secondary border border-outline px-4 py-3 text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            >
              {users.length === 0 ? (
                <option value="">No active accounts available</option>
              ) : null}
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
            </select>
            {errors.userId ? (
              <p className="font-body text-body-sm text-error">{errors.userId}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="grant-plan" className="font-label text-label-md text-on-surface">
              Active Plan
            </label>
            <select
              id="grant-plan"
              value={form.planId}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, planId: e.target.value }));
                if (errors.planId) setErrors((prev) => ({ ...prev, planId: '' }));
              }}
              className="w-full rounded bg-surface-secondary border border-outline px-4 py-3 text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            >
              {plans.length === 0 ? (
                <option value="">No active plans available</option>
              ) : null}
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatINR(p.price)} ({p.durationDays} days)
                </option>
              ))}
            </select>
            {errors.planId ? (
              <p className="font-body text-body-sm text-error">{errors.planId}</p>
            ) : null}
          </div>

          <Input
            label="Optional Start Date (YYYY-MM-DD)"
            type="date"
            min={todayMin}
            value={form.startDate}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, startDate: e.target.value }));
              if (errors.startDate) {
                setErrors((prev) => ({ ...prev, startDate: '' }));
              }
            }}
            error={errors.startDate}
            helperText="Leave empty to start now or automatically queue after active coverage."
            inputClassName="bg-surface-secondary"
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="grant-notes" className="font-label text-label-md text-on-surface">
              Audit Notes
            </label>
            <textarea
              id="grant-notes"
              rows={3}
              maxLength={500}
              value={form.notes}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, notes: e.target.value }));
                if (errors.notes) setErrors((prev) => ({ ...prev, notes: '' }));
              }}
              placeholder="Reason for manual grant (e.g., Front-desk cash receipt #102, corporate trial)..."
              className="w-full rounded bg-surface-secondary border border-outline px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            />
            {errors.notes ? (
              <p className="font-body text-body-sm text-error">{errors.notes}</p>
            ) : null}
          </div>
        </form>
      )}
    </AdminModal>
  );
}
