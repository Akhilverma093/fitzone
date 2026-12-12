import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import BrandLogo from '../common/BrandLogo';
import Container from '../common/Container';
import Button from '../ui/Button';
import { useAuth } from '../../hooks/useAuth';
import { cn } from '../../utils/cn';

const NAV_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Services', to: '/services' },
  { label: 'Trainers', to: '/trainers' },
  { label: 'Membership', to: '/membership' },
  { label: 'Contact', to: '/contact' },
];

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isAuthenticated, user, logout } = useAuth();

  const dashboardPath = user?.role === 'admin' ? '/admin' : '/dashboard';

  return (
    <header className="sticky top-0 z-50 bg-surface/95 backdrop-blur-sm border-b border-outline">
      <Container className="h-20 flex items-center justify-between gap-6">
        <BrandLogo to="/" />

        <nav aria-label="Primary Navigation" className="hidden lg:flex items-center gap-8">
          {NAV_LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/'}
              className={({ isActive }) =>
                cn(
                  'font-label text-label-lg transition-colors duration-state-change',
                  isActive
                    ? 'text-primary'
                    : 'text-on-surface-muted hover:text-primary'
                )
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {isAuthenticated ? (
            <>
              <Button to={dashboardPath} variant="tertiary" size="md">
                {user?.role === 'admin' ? 'Admin Console' : 'Dashboard'}
              </Button>
              <Button onClick={logout} variant="secondary" size="md">
                Logout
              </Button>
            </>
          ) : (
            <>
              <Button to="/login" variant="tertiary" size="md">
                Login
              </Button>
              <Button to="/signup" variant="primary" size="md">
                Join Now
              </Button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Close Menu' : 'Open Menu'}
          aria-expanded={mobileOpen}
          className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded bg-surface-card border border-outline text-on-surface hover:border-primary transition-colors"
        >
          {mobileOpen ? (
            <X className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Menu className="w-5 h-5" aria-hidden="true" />
          )}
        </button>
      </Container>

      {mobileOpen ? (
        <div className="lg:hidden border-t border-outline bg-surface-secondary px-6 py-6 flex flex-col gap-4">
          {NAV_LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  'font-label text-label-lg py-1 transition-colors',
                  isActive ? 'text-primary' : 'text-on-surface-muted hover:text-primary'
                )
              }
            >
              {link.label}
            </NavLink>
          ))}

          <div className="pt-4 border-t border-outline flex items-center gap-3">
            {isAuthenticated ? (
              <>
                <Link
                  to={dashboardPath}
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 text-center py-2.5 rounded border border-outline-strong text-on-surface font-label text-label-lg"
                >
                  Dashboard
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    setMobileOpen(false);
                  }}
                  className="flex-1 text-center py-2.5 rounded bg-primary text-on-primary font-label text-label-lg uppercase"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 text-center py-2.5 rounded border border-outline-strong text-on-surface font-label text-label-lg"
                >
                  Login
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 text-center py-2.5 rounded bg-primary text-on-primary font-label text-label-lg uppercase"
                >
                  Join Now
                </Link>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
