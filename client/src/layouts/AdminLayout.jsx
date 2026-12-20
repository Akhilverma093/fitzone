import { useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CreditCard,
  Layers,
  LogOut,
  MessageSquare,
  Receipt,
  ShieldAlert,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import AdminModal from '../components/admin/AdminModal';
import BrandLogo from '../components/common/BrandLogo';
import Button from '../components/ui/Button';
import { useAuth } from '../hooks/useAuth';
import { cn } from '../utils/cn';

const ADMIN_NAV_ITEMS = [
  { label: 'Overview', to: '/admin', icon: BarChart3, end: true },
  { label: 'User Management', to: '/admin/users', icon: Users },
  { label: 'Memberships', to: '/admin/memberships', icon: CreditCard },
  { label: 'Plans', to: '/admin/plans', icon: Layers },
  { label: 'Payment History', to: '/admin/payments', icon: Receipt },
  { label: 'Enquiries', to: '/admin/enquiries', icon: MessageSquare },
];

export default function AdminLayout() {
  const { logout, logoutAll } = useAuth();
  const navigate = useNavigate();

  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [logoutAllError, setLogoutAllError] = useState('');
  const logoutAllLockRef = useRef(false);

  function handleOpenLogoutAll() {
    setLogoutAllError('');
    setLogoutAllOpen(true);
  }

  function handleCloseLogoutAll() {
    if (loggingOutAll) return;
    setLogoutAllError('');
    setLogoutAllOpen(false);
  }

  async function handleConfirmLogoutAll() {
    if (logoutAllLockRef.current || loggingOutAll) return;
    logoutAllLockRef.current = true;
    setLoggingOutAll(true);
    setLogoutAllError('');

    try {
      if (typeof logoutAll !== 'function') {
        throw new Error('Global logout service is unavailable.');
      }
      await logoutAll();
      setLogoutAllOpen(false);
      toast.success('Signed out from all admin devices.');
      navigate('/login', {
        replace: true,
        state: {
          authNotice: {
            type: 'info',
            message:
              'You have been signed out from all devices. Please log in again.',
          },
        },
      });
    } catch (error) {
      const message =
        error?.normalizedMessage ||
        error?.message ||
        'Unable to sign out from all devices right now.';
      setLogoutAllError(message);
      toast.error(message);
    } finally {
      setLoggingOutAll(false);
      logoutAllLockRef.current = false;
    }
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-surface text-on-surface">
      <aside className="w-full lg:w-[260px] lg:min-h-screen bg-surface-secondary border-b lg:border-b-0 lg:border-r border-outline flex flex-col justify-between shrink-0">
        <div className="p-6 flex flex-col gap-6 lg:gap-8">
          <div className="flex items-center justify-between gap-3">
            <BrandLogo to="/" size="sm" />
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-surface-card border border-outline font-label text-label-md text-primary uppercase">
                Admin
              </span>
              <button
                type="button"
                onClick={handleOpenLogoutAll}
                aria-label="Log Out All Devices"
                title="Log Out All Devices"
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-surface-card border border-outline text-on-surface-muted hover:text-primary font-label text-label-sm transition-colors"
              >
                <ShieldAlert className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={logout}
                aria-label="Logout"
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-surface-card border border-outline text-on-surface-muted hover:text-error font-label text-label-sm transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </div>

          <nav aria-label="Admin Navigation" className="flex lg:flex-col gap-2 overflow-x-auto pb-1 lg:pb-0">
            {ADMIN_NAV_ITEMS.map(({ label, to, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-4 py-3 rounded font-label text-label-lg whitespace-nowrap transition-colors duration-state-change',
                    isActive
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-muted hover:bg-surface-card hover:text-on-surface'
                  )
                }
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="hidden lg:flex flex-col gap-1.5 p-6 border-t border-outline">
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded text-on-surface-muted hover:bg-surface-card hover:text-error font-label text-label-lg transition-colors"
          >
            <LogOut className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>Logout</span>
          </button>
          <button
            type="button"
            onClick={handleOpenLogoutAll}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded text-on-surface-muted hover:bg-surface-card hover:text-primary font-label text-label-md transition-colors"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Log Out All Devices</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-6 md:p-10 max-w-6xl w-full flex flex-col gap-8">
        <Outlet />
      </main>

      <AdminModal
        open={logoutAllOpen}
        onClose={handleCloseLogoutAll}
        disableClose={loggingOutAll}
        title="Log Out All Devices"
        subtitle="Revoke all active sessions for your administrator account."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={handleCloseLogoutAll}
              disabled={loggingOutAll}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={loggingOutAll}
              disabled={loggingOutAll}
              onClick={handleConfirmLogoutAll}
            >
              Confirm Logout All
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="font-body text-body-md text-on-surface-muted">
            This will invalidate all active sessions across your browsers and
            devices and return you to the login page.
          </p>
          {logoutAllError ? (
            <div
              role="alert"
              className="rounded border border-error/40 bg-error/15 px-4 py-3 font-body text-body-sm text-error"
            >
              {logoutAllError}
            </div>
          ) : null}
        </div>
      </AdminModal>
    </div>
  );
}
