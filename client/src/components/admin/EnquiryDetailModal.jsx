import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Mail, Phone, User } from 'lucide-react';
import toast from 'react-hot-toast';
import AdminModal from './AdminModal';
import Button from '../ui/Button';
import Loading from '../ui/Loading';
import StatusBadge from '../ui/StatusBadge';
import { adminService, extractApiErrorMessage } from '../../services/adminService';
import { validateEnquiryUpdateForm } from '../../utils/adminValidators';
import { formatDateTime } from '../../utils/formatters';

const STATUS_OPTIONS = [
  { value: 'new', label: 'New' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'archived', label: 'Archived' },
];

export default function EnquiryDetailModal({
  enquiryId,
  onClose,
  onUpdated,
}) {
  const [enquiry, setEnquiry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [status, setStatus] = useState('new');
  const [adminNote, setAdminNote] = useState('');
  const [formErrors, setFormErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);
  const saveLockRef = useRef(false);

  const loadEnquiry = useCallback(async () => {
    if (!enquiryId) return;
    setLoading(true);
    setLoadError('');
    setApiError('');
    setFormErrors({});
    try {
      const data = await adminService.getEnquiryById(enquiryId);
      const record = data?.enquiry || null;
      setEnquiry(record);
      setStatus(record?.status || 'new');
      setAdminNote(record?.adminNote || '');
    } catch (err) {
      setLoadError(
        extractApiErrorMessage(err, 'Unable to load contact enquiry details.')
      );
    } finally {
      setLoading(false);
    }
  }, [enquiryId]);

  useEffect(() => {
    if (!enquiryId) return;
    loadEnquiry();
  }, [enquiryId, loadEnquiry]);

  const hasChanges = Boolean(
    enquiry &&
      (status !== enquiry.status ||
        adminNote.trim() !== String(enquiry.adminNote || '').trim())
  );

  async function handleSubmit(event) {
    event.preventDefault();
    if (!enquiry || saveLockRef.current || saving || !hasChanges) {
      return;
    }

    const validationErrors = validateEnquiryUpdateForm({ status, adminNote });
    if (Object.keys(validationErrors).length > 0) {
      setFormErrors(validationErrors);
      return;
    }

    const payload = {};
    if (status !== enquiry.status) {
      payload.status = status;
    }
    if (adminNote.trim() !== String(enquiry.adminNote || '').trim()) {
      payload.adminNote = adminNote.trim();
    }

    saveLockRef.current = true;
    setSaving(true);
    setApiError('');
    setFormErrors({});

    try {
      const data = await adminService.updateEnquiry(enquiry.id, payload);
      const updated = data?.enquiry || null;
      if (updated) {
        setEnquiry(updated);
        setStatus(updated.status);
        setAdminNote(updated.adminNote || '');
      }
      toast.success(data?.message || 'Contact inquiry updated successfully.');
      onUpdated?.();
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Unable to update inquiry.');
      setApiError(msg);
      toast.error(msg);
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  }

  return (
    <AdminModal
      open={Boolean(enquiryId)}
      onClose={onClose}
      disableClose={saving}
      title="Enquiry Details"
      subtitle="Inspect visitor submission, email notification state, and manage resolution."
      maxWidthClass="max-w-2xl"
      footer={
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
          {enquiry && !loading && !loadError ? (
            <Button
              type="submit"
              form="enquiry-update-form"
              variant="primary"
              size="sm"
              loading={saving}
              disabled={!hasChanges || saving}
            >
              Save Changes
            </Button>
          ) : null}
        </>
      }
    >
      {loading ? (
        <Loading label="Loading enquiry details..." />
      ) : loadError ? (
        <div
          role="alert"
          className="rounded border border-error/40 bg-error/10 p-5 flex flex-col items-start gap-3"
        >
          <p className="font-body text-body-sm text-on-surface">{loadError}</p>
          <Button type="button" variant="secondary" size="sm" onClick={loadEnquiry}>
            Retry
          </Button>
        </div>
      ) : !enquiry ? (
        <p className="font-body text-body-sm text-on-surface-muted">
          Contact enquiry record is unavailable.
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="bg-surface-secondary border border-outline rounded-md p-5 flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 text-on-surface font-title text-title-md">
                <User className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                <span>{enquiry.name}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-on-surface-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span>{enquiry.email}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span>{enquiry.phone}</span>
                </span>
              </div>
              <p className="font-body text-label-sm text-on-surface-muted tabular-nums">
                Submitted: {formatDateTime(enquiry.createdAt)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={enquiry.status} compact />
              <StatusBadge status={enquiry.notificationStatus} compact />
            </div>
          </div>

          {enquiry.notificationStatus === 'failed' ? (
            <div
              role="alert"
              className="rounded border border-error/40 bg-error/15 p-4 flex items-start gap-3"
            >
              <AlertTriangle
                className="w-5 h-5 text-error shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <p className="font-label text-label-sm uppercase text-error">
                  Admin Email Notification Failed
                </p>
                <p className="font-body text-body-sm text-on-surface mt-0.5">
                  {enquiry.notificationError ||
                    'SMTP delivery failed when this enquiry was submitted. The visitor message is safely saved here.'}
                </p>
              </div>
            </div>
          ) : enquiry.notificationStatus === 'sent' && enquiry.notifiedAt ? (
            <div className="rounded border border-primary/30 bg-primary-container/40 px-4 py-3 flex items-center gap-2.5 text-body-sm text-on-primary-container">
              <CheckCircle2 className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Admin email notification delivered on {formatDateTime(enquiry.notifiedAt)}.
              </span>
            </div>
          ) : null}

          <div className="bg-surface-secondary border border-outline rounded-md p-5 flex flex-col gap-2">
            <h3 className="font-label text-label-sm uppercase text-on-surface-muted">
              Visitor Message
            </h3>
            <p className="font-body text-body-md text-on-surface whitespace-pre-wrap break-words">
              {enquiry.message}
            </p>
          </div>

          {enquiry.resolvedAt || enquiry.resolvedByEmail ? (
            <div className="rounded border border-outline bg-surface-secondary px-4 py-3 font-body text-body-sm text-on-surface-muted tabular-nums">
              Resolved
              {enquiry.resolvedByEmail ? ` by ${enquiry.resolvedByEmail}` : ''}
              {enquiry.resolvedAt ? ` on ${formatDateTime(enquiry.resolvedAt)}` : ''}.
            </div>
          ) : null}

          {apiError ? (
            <div
              role="alert"
              className="rounded border border-error/40 bg-error/15 px-4 py-3 font-body text-body-sm text-error"
            >
              {apiError}
            </div>
          ) : null}

          <form
            id="enquiry-update-form"
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-col gap-4 border-t border-outline pt-4"
          >
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="enquiry-status-select"
                className="font-label text-label-md text-on-surface"
              >
                Enquiry Status
              </label>
              <select
                id="enquiry-status-select"
                name="status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  if (formErrors.status) {
                    setFormErrors((prev) => ({ ...prev, status: '' }));
                  }
                }}
                className="w-full rounded bg-surface-secondary border border-outline px-4 py-2.5 text-body-sm text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {formErrors.status ? (
                <p className="font-body text-body-sm text-error">
                  {formErrors.status}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="enquiry-admin-note"
                  className="font-label text-label-md text-on-surface"
                >
                  Internal Admin Note
                </label>
                <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                  {adminNote.trim().length}/500
                </span>
              </div>
              <textarea
                id="enquiry-admin-note"
                name="adminNote"
                rows={3}
                maxLength={500}
                value={adminNote}
                onChange={(e) => {
                  setAdminNote(e.target.value);
                  if (formErrors.adminNote) {
                    setFormErrors((prev) => ({ ...prev, adminNote: '' }));
                  }
                }}
                placeholder="Add follow-up notes, call summary, or tour confirmation details..."
                className="w-full rounded bg-surface-secondary border border-outline px-4 py-3 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
              {formErrors.adminNote ? (
                <p className="font-body text-body-sm text-error">
                  {formErrors.adminNote}
                </p>
              ) : null}
            </div>
          </form>
        </div>
      )}
    </AdminModal>
  );
}
