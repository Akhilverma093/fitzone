import { NavLink, Outlet } from 'react-router-dom';
import { CreditCard, LayoutDashboard, LogOut, Receipt, User } from 'lucide-react';
import BrandLogo from '../components/common/BrandLogo';
import { useAuth } from '../hooks/useAuth';
import { cn } from '../utils/cn';

const USER_NAV_ITEMS = [
  { label: 'Overview', to: '/dashboard', icon: LayoutDashboard, end: true },
  { label: 'My Membership', to: '/dashboard/membership', icon: CreditCard },
  { label: 'Payment History', to: '/dashboard/payments', icon: Receipt },
  { label: 'My Profile', to: '/dashboard/profile', icon: User },
];

export default function DashboardLayout() {
  const { logout } = useAuth();

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-surface text-on-surface">
      <aside className="w-full lg:w-[260px] lg:min-h-screen bg-surface-secondary border-b lg:border-b-0 lg:border-r border-outline flex flex-col justify-between shrink-0">
        <div className="p-6 flex flex-col gap-6 lg:gap-8">
          <div className="flex items-center justify-between gap-3">
            <BrandLogo to="/" size="sm" />
            <div className="flex items-center gap-3 lg:hidden">
              <span className="font-label text-label-md text-primary uppercase">
                Member Portal
              </span>
              <button
                type="button"
                onClick={logout}
                aria-label="Logout"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-surface-card border border-outline text-on-surface-muted hover:text-error font-label text-label-sm transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </div>

          <nav aria-label="Member Sidebar" className="flex lg:flex-col gap-2 overflow-x-auto pb-1 lg:pb-0">
            {USER_NAV_ITEMS.map(({ label, to, icon: Icon, end }) => (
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

        <div className="hidden lg:block p-6 border-t border-outline">
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded text-on-surface-muted hover:bg-surface-card hover:text-error font-label text-label-lg transition-colors"
          >
            <LogOut className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-6 md:p-10 max-w-6xl w-full flex flex-col gap-8">
        <Outlet />
      </main>
    </div>
  );
}
