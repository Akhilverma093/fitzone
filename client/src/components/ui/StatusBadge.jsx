import { cn } from '../../utils/cn';

const STATUS_STYLES = {
  active: {
    label: 'Active Membership',
    shortLabel: 'Active',
    wrapper: 'bg-primary-container border-primary/40 text-on-primary-container',
    dot: 'bg-primary',
  },
  expiring: {
    label: 'Expiring Soon',
    shortLabel: 'Expiring Soon',
    wrapper: 'bg-warning/15 border-warning/40 text-warning',
    dot: 'bg-warning',
  },
  scheduled: {
    label: 'Scheduled',
    shortLabel: 'Scheduled',
    wrapper: 'bg-warning/15 border-warning/40 text-warning',
    dot: 'bg-warning',
  },
  expired: {
    label: 'Expired',
    shortLabel: 'Expired',
    wrapper: 'bg-error/15 border-error/40 text-error',
    dot: 'bg-error',
  },
  cancelled: {
    label: 'Cancelled',
    shortLabel: 'Cancelled',
    wrapper: 'bg-error/15 border-error/40 text-error',
    dot: 'bg-error',
  },
  none: {
    label: 'No Membership',
    shortLabel: 'None',
    wrapper: 'bg-surface-secondary border-outline text-on-surface-muted',
    dot: 'bg-on-surface-muted',
  },
  paid: {
    label: 'Paid',
    shortLabel: 'Paid',
    wrapper: 'bg-primary-container border-primary/40 text-on-primary-container',
    dot: 'bg-primary',
  },
  pending: {
    label: 'Pending',
    shortLabel: 'Pending',
    wrapper: 'bg-warning/15 border-warning/40 text-warning',
    dot: 'bg-warning',
  },
  failed: {
    label: 'Failed',
    shortLabel: 'Failed',
    wrapper: 'bg-error/15 border-error/40 text-error',
    dot: 'bg-error',
  },
  refunded: {
    label: 'Refunded',
    shortLabel: 'Refunded',
    wrapper: 'bg-surface-secondary border-outline text-on-surface-muted',
    dot: 'bg-on-surface-muted',
  },
  suspended: {
    label: 'Suspended',
    shortLabel: 'Suspended',
    wrapper: 'bg-error/15 border-error/40 text-error',
    dot: 'bg-error',
  },
  inactive: {
    label: 'Disabled',
    shortLabel: 'Disabled',
    wrapper: 'bg-surface-secondary border-outline text-on-surface-muted',
    dot: 'bg-on-surface-muted',
  },
  enabled: {
    label: 'Active Plan',
    shortLabel: 'Active',
    wrapper: 'bg-primary-container border-primary/40 text-on-primary-container',
    dot: 'bg-primary',
  },
  admin_grant: {
    label: 'Admin Grant',
    shortLabel: 'Admin Grant',
    wrapper: 'bg-warning/15 border-warning/40 text-warning',
    dot: 'bg-warning',
  },
  razorpay: {
    label: 'Razorpay Paid',
    shortLabel: 'Razorpay',
    wrapper: 'bg-primary-container border-primary/40 text-on-primary-container',
    dot: 'bg-primary',
  },
  admin: {
    label: 'Admin',
    shortLabel: 'Admin',
    wrapper: 'bg-primary-container border-primary/40 text-on-primary-container',
    dot: 'bg-primary',
  },
  user: {
    label: 'Member',
    shortLabel: 'User',
    wrapper: 'bg-surface-secondary border-outline text-on-surface-muted',
    dot: 'bg-on-surface-muted',
  },
  new: {
    label: 'New Enquiry',
    shortLabel: 'New',
    wrapper: 'bg-warning/15 border-warning/40 text-warning',
    dot: 'bg-warning',
  },
  in_progress: {
    label: 'In Progress',
    shortLabel: 'In Progress',
    wrapper: 'bg-primary-container/60 border-primary/30 text-on-primary-container',
    dot: 'bg-primary',
  },
  resolved: {
    label: 'Resolved',
    shortLabel: 'Resolved',
    wrapper: 'bg-primary-container border-primary/40 text-on-primary-container',
    dot: 'bg-primary',
  },
  archived: {
    label: 'Archived',
    shortLabel: 'Archived',
    wrapper: 'bg-surface-secondary border-outline text-on-surface-muted',
    dot: 'bg-on-surface-muted',
  },
  sent: {
    label: 'Email Sent',
    shortLabel: 'Sent',
    wrapper: 'bg-primary-container border-primary/40 text-on-primary-container',
    dot: 'bg-primary',
  },
  dev_fallback: {
    label: 'Dev Fallback',
    shortLabel: 'Dev Mode',
    wrapper: 'bg-surface-secondary border-outline text-on-surface-muted',
    dot: 'bg-on-surface-muted',
  },
};

export default function StatusBadge({
  status = 'none',
  isExpiringSoon = false,
  compact = false,
  className = '',
}) {
  const key =
    status === 'active' && isExpiringSoon
      ? 'expiring'
      : STATUS_STYLES[status]
        ? status
        : 'none';
  const config = STATUS_STYLES[key];

  return (
    <span
      role="status"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-label uppercase tracking-wide whitespace-nowrap',
        compact ? 'px-2.5 py-1 text-label-sm' : 'px-3.5 py-1.5 text-label-md',
        config.wrapper,
        className
      )}
    >
      <span className={cn('w-2 h-2 rounded-full shrink-0', config.dot)} />
      <span>{compact ? config.shortLabel : config.label}</span>
    </span>
  );
}
