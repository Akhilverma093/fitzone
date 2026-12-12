import { Link, Outlet } from 'react-router-dom';
import BrandLogo from '../components/common/BrandLogo';

export default function AuthLayout() {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-surface text-on-surface">
      {/* Left Brand / Atmosphere Panel matching Stitch auth split screen */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 border-r border-outline bg-surface-secondary overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-surface/80 to-surface pointer-events-none" />

        <div className="relative z-10">
          <BrandLogo to="/" />
        </div>

        <div className="relative z-10 max-w-md flex flex-col gap-3">
          <p className="font-headline text-display-lg uppercase text-on-surface leading-none">
            CONSISTENCY <span className="text-primary">BEATS</span> INTENSITY.
          </p>
          <p className="font-body text-body-md text-on-surface-muted">
            Access your FitZone portal to manage memberships, track renewals, and stay locked into your training blocks.
          </p>
        </div>
      </div>

      {/* Right Form Container */}
      <main className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md flex flex-col gap-8">
          <div className="flex items-center justify-between lg:hidden">
            <BrandLogo to="/" size="sm" />
            <Link
              to="/"
              className="font-label text-label-md text-on-surface-muted hover:text-primary transition-colors"
            >
              Back to Home
            </Link>
          </div>

          <Outlet />
        </div>
      </main>
    </div>
  );
}
