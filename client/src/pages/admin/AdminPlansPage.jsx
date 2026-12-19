import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Layers, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import SectionHeading from '../../components/common/SectionHeading';
import AdminModal from '../../components/admin/AdminModal';
import {
  AdminEmptyState,
  AdminErrorBanner,
} from '../../components/admin/AdminStateBlocks';
import PlanFormModal from '../../components/admin/PlanFormModal';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import StatusBadge from '../../components/ui/StatusBadge';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import { formatINR } from '../../utils/formatters';

export default function AdminPlansPage() {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminService.listPlans();
      setPlans(data.plans || []);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load membership plans.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  async function handleToggleActive(plan) {
    if (!plan || busyId) return;
    setBusyId(plan.id);
    try {
      const res = await adminService.updatePlan(plan.id, {
        isActive: !plan.isActive,
      });
      toast.success(
        res.plan.isActive
          ? `${res.plan.name} enabled.`
          : `${res.plan.name} disabled.`
      );
      await loadPlans();
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Unable to update plan status.'));
    } finally {
      setBusyId('');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await adminService.deletePlan(deleteTarget.id);
      toast.success(res.message || 'Plan deleted.');
      setDeleteTarget(null);
      await loadPlans();
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Unable to delete plan.'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-6">
        <SectionHeading
          eyebrow="Admin Console"
          title="PLAN"
          highlight="MANAGEMENT"
          subtitle="Configure membership pricing, duration, features, and availability across public and member portals."
          as="h1"
          size="lg"
        />
        <Button
          type="button"
          variant="primary"
          size="md"
          leftIcon={Plus}
          onClick={() => {
            setEditingPlan(null);
            setFormOpen(true);
          }}
          className="self-start sm:self-auto"
        >
          Create Plan
        </Button>
      </header>

      {loading ? (
        <Loading label="Loading membership plans..." />
      ) : error ? (
        <AdminErrorBanner message={error} onRetry={loadPlans} />
      ) : plans.length === 0 ? (
        <AdminEmptyState
          icon={Layers}
          title="No Membership Plans"
          description="Create your first membership plan to enable customer signups and Razorpay orders."
        />
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {plans.map((plan) => {
            const isReferenced =
              (plan.membershipCount || 0) > 0 || (plan.paymentCount || 0) > 0;
            const isBusy = busyId === plan.id;

            return (
              <article
                key={plan.id}
                className={`bg-surface-card rounded-md p-6 flex flex-col justify-between gap-6 border ${
                  plan.isPopular ? 'border-primary/70' : 'border-outline'
                }`}
              >
                <div className="flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-headline text-headline-md uppercase text-on-surface">
                        {plan.name}
                      </h2>
                      <p className="font-label text-label-sm uppercase text-on-surface-muted">
                        Slug: {plan.slug} • {plan.durationMonths}m / {plan.durationDays}d
                      </p>
                    </div>
                    <StatusBadge
                      status={plan.isActive ? 'enabled' : 'inactive'}
                      compact
                    />
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-headline text-display-lg text-primary tabular-nums">
                      {formatINR(plan.price)}
                    </p>
                    {plan.isPopular ? (
                      <span className="px-2.5 py-1 rounded-full bg-primary text-on-primary font-label text-label-sm uppercase">
                        Most Popular
                      </span>
                    ) : null}
                  </div>

                  <p className="font-body text-body-sm text-on-surface-muted">
                    {plan.description}
                  </p>

                  <p className="font-label text-label-sm uppercase text-on-surface-muted tabular-nums">
                    References: {plan.membershipCount || 0} memberships •{' '}
                    {plan.paymentCount || 0} payments
                  </p>

                  <ul className="flex flex-col gap-2 border-t border-outline pt-4">
                    {(plan.features || []).map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2.5 font-body text-body-sm text-on-surface"
                      >
                        <CheckCircle2
                          className="w-4 h-4 text-primary shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <footer className="flex flex-wrap items-center gap-2 pt-4 border-t border-outline">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={Boolean(busyId)}
                    onClick={() => {
                      setEditingPlan(plan);
                      setFormOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={isBusy}
                    disabled={Boolean(busyId)}
                    onClick={() => handleToggleActive(plan)}
                  >
                    {plan.isActive ? 'Disable' : 'Enable'}
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={isReferenced || Boolean(busyId)}
                    title={
                      isReferenced
                        ? 'Referenced plans cannot be deleted. Disable instead.'
                        : 'Delete unreferenced plan'
                    }
                    onClick={() => setDeleteTarget(plan)}
                  >
                    Delete
                  </Button>
                </footer>
              </article>
            );
          })}
        </section>
      )}

      <PlanFormModal
        open={formOpen}
        plan={editingPlan}
        onClose={() => {
          setFormOpen(false);
          setEditingPlan(null);
        }}
        onSaved={loadPlans}
      />

      <AdminModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Membership Plan"
        subtitle={deleteTarget ? `${deleteTarget.name} (${deleteTarget.slug})` : ''}
        maxWidthClass="max-w-md"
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
              Confirm Delete
            </Button>
          </>
        }
      >
        <p className="font-body text-body-sm text-on-surface-muted">
          This plan has no membership or payment references. Deleting it removes it permanently from MongoDB.
        </p>
      </AdminModal>
    </>
  );
}
