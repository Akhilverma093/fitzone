import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import AdminModal from './AdminModal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import {
  PLAN_MONTH_DAY_BOUNDS,
  validatePlanForm,
} from '../../utils/adminValidators';

const SLUG_TO_MONTHS = {
  monthly: 1,
  'half-yearly': 6,
  yearly: 12,
};

export default function PlanFormModal({ open, plan = null, onClose, onSaved }) {
  const isEdit = Boolean(plan);
  const [form, setForm] = useState({
    name: '',
    slug: 'monthly',
    description: '',
    price: '',
    durationMonths: 1,
    durationDays: 30,
    featuresText: '',
    isPopular: false,
    isActive: true,
  });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setApiError('');
    if (plan) {
      setForm({
        name: plan.name || '',
        slug: plan.slug || 'monthly',
        description: plan.description || '',
        price: String(plan.price ?? ''),
        durationMonths: Number(plan.durationMonths) || 1,
        durationDays: Number(plan.durationDays) || 30,
        featuresText: Array.isArray(plan.features) ? plan.features.join('\n') : '',
        isPopular: Boolean(plan.isPopular),
        isActive: plan.isActive !== undefined ? Boolean(plan.isActive) : true,
      });
    } else {
      setForm({
        name: '',
        slug: 'monthly',
        description: '',
        price: '',
        durationMonths: 1,
        durationDays: 30,
        featuresText: '',
        isPopular: false,
        isActive: true,
      });
    }
  }, [open, plan]);

  function handleSlugChange(nextSlug) {
    const suggestedMonths = SLUG_TO_MONTHS[nextSlug] || 1;
    const suggestedDays = PLAN_MONTH_DAY_BOUNDS[suggestedMonths]?.defaultDays || 30;
    setForm((prev) => ({
      ...prev,
      slug: nextSlug,
      durationMonths: suggestedMonths,
      durationDays: suggestedDays,
    }));
    setErrors((prev) => ({ ...prev, slug: '', durationMonths: '', durationDays: '' }));
  }

  function handleMonthsChange(nextMonths) {
    const months = Number(nextMonths);
    const defaultDays = PLAN_MONTH_DAY_BOUNDS[months]?.defaultDays || 30;
    setForm((prev) => ({
      ...prev,
      durationMonths: months,
      durationDays: defaultDays,
    }));
    setErrors((prev) => ({ ...prev, durationMonths: '', durationDays: '' }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setApiError('');

    const validationErrors = validatePlanForm(form, { isEdit });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const features = form.featuresText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      if (isEdit) {
        await adminService.updatePlan(plan.id, {
          name: form.name.trim(),
          description: form.description.trim(),
          price: Number(form.price),
          durationMonths: Number(form.durationMonths),
          durationDays: Number(form.durationDays),
          features,
          isPopular: Boolean(form.isPopular),
          isActive: Boolean(form.isActive),
        });
        toast.success('Membership plan updated.');
      } else {
        await adminService.createPlan({
          name: form.name.trim(),
          slug: form.slug,
          description: form.description.trim(),
          price: Number(form.price),
          currency: 'INR',
          durationMonths: Number(form.durationMonths),
          durationDays: Number(form.durationDays),
          features,
          isPopular: Boolean(form.isPopular),
          isActive: Boolean(form.isActive),
        });
        toast.success('Membership plan created.');
      }
      onSaved?.();
      onClose();
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Unable to save membership plan.');
      setApiError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AdminModal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit Plan: ${plan.name}` : 'Create Membership Plan'}
      subtitle={
        isEdit
          ? 'Price changes apply cleanly to new orders without mutating historical Payment snapshots.'
          : 'Configure a supported FitZone membership tier in MongoDB.'
      }
      maxWidthClass="max-w-2xl"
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
            form="admin-plan-form"
            variant="primary"
            size="sm"
            loading={submitting}
          >
            {isEdit ? 'Save Plan' : 'Create Plan'}
          </Button>
        </>
      }
    >
      <form
        id="admin-plan-form"
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-5"
      >
        {apiError ? (
          <div className="bg-error/10 border border-error/40 rounded-md p-3.5 font-body text-body-sm text-error">
            {apiError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Plan Name"
            required
            value={form.name}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, name: e.target.value }));
              if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
            }}
            error={errors.name}
            placeholder="e.g. Monthly Plan"
            inputClassName="bg-surface-secondary"
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="plan-slug" className="font-label text-label-md text-on-surface">
              Plan Slug
            </label>
            <select
              id="plan-slug"
              disabled={isEdit}
              value={form.slug}
              onChange={(e) => handleSlugChange(e.target.value)}
              className="w-full rounded bg-surface-secondary border border-outline px-4 py-3 text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none disabled:opacity-60"
            >
              <option value="monthly">monthly</option>
              <option value="half-yearly">half-yearly</option>
              <option value="yearly">yearly</option>
            </select>
            {errors.slug ? (
              <p className="font-body text-body-sm text-error">{errors.slug}</p>
            ) : isEdit ? (
              <p className="font-body text-body-sm text-on-surface-muted">
                Slug is immutable to preserve public checkout routes.
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input
            label="Price (INR)"
            type="number"
            min={0}
            max={1000000}
            required
            value={form.price}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, price: e.target.value }));
              if (errors.price) setErrors((prev) => ({ ...prev, price: '' }));
            }}
            error={errors.price}
            placeholder="999"
            inputClassName="bg-surface-secondary"
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="plan-months" className="font-label text-label-md text-on-surface">
              Duration (Months)
            </label>
            <select
              id="plan-months"
              value={form.durationMonths}
              onChange={(e) => handleMonthsChange(e.target.value)}
              className="w-full rounded bg-surface-secondary border border-outline px-4 py-3 text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            >
              <option value={1}>1 Month</option>
              <option value={6}>6 Months</option>
              <option value={12}>12 Months</option>
            </select>
            {errors.durationMonths ? (
              <p className="font-body text-body-sm text-error">
                {errors.durationMonths}
              </p>
            ) : null}
          </div>

          <Input
            label="Duration (Days)"
            type="number"
            min={1}
            max={3650}
            required
            value={form.durationDays}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, durationDays: e.target.value }));
              if (errors.durationDays) {
                setErrors((prev) => ({ ...prev, durationDays: '' }));
              }
            }}
            error={errors.durationDays}
            inputClassName="bg-surface-secondary"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="plan-desc" className="font-label text-label-md text-on-surface">
            Description
          </label>
          <textarea
            id="plan-desc"
            rows={2}
            maxLength={500}
            value={form.description}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, description: e.target.value }));
              if (errors.description) {
                setErrors((prev) => ({ ...prev, description: '' }));
              }
            }}
            placeholder="Describe who this membership tier is best suited for..."
            className="w-full rounded bg-surface-secondary border border-outline px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          />
          {errors.description ? (
            <p className="font-body text-body-sm text-error">{errors.description}</p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="plan-features" className="font-label text-label-md text-on-surface">
            Features (One per line, max 20)
          </label>
          <textarea
            id="plan-features"
            rows={4}
            value={form.featuresText}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, featuresText: e.target.value }));
              if (errors.featuresText) {
                setErrors((prev) => ({ ...prev, featuresText: '' }));
              }
            }}
            placeholder={'Standard gym access (5 AM – 11 PM)\nStrength floor & cardio deck'}
            className="w-full rounded bg-surface-secondary border border-outline px-4 py-3 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          />
          {errors.featuresText ? (
            <p className="font-body text-body-sm text-error">{errors.featuresText}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isPopular}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, isPopular: e.target.checked }))
              }
              className="rounded bg-surface-secondary border-outline text-primary focus:ring-primary"
            />
            <span className="font-body text-body-sm text-on-surface">
              Mark as Most Popular
            </span>
          </label>

          <label className="inline-flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, isActive: e.target.checked }))
              }
              className="rounded bg-surface-secondary border-outline text-primary focus:ring-primary"
            />
            <span className="font-body text-body-sm text-on-surface">
              Active (visible on public & member pages)
            </span>
          </label>
        </div>
      </form>
    </AdminModal>
  );
}
