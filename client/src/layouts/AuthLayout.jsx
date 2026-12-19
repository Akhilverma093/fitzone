import { Link, Outlet } from 'react-router-dom';
import BrandLogo from '../components/common/BrandLogo';
import MediaImage from '../components/public/MediaImage';

const AUTH_SIDEBAR_IMAGE = '/images/auth-bg.jpg';

export default function AuthLayout() {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-surface text-on-surface">
      {/* Left Fitness Photo Panel matching Stitch login & signup designs */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 border-r border-outline overflow-hidden">
        <MediaImage
          src={AUTH_SIDEBAR_IMAGE}
          alt="Athlete preparing for a lift at FitZone"
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover opacity-65"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/50 to-surface/40 pointer-events-none" />

        <div className="relative z-10">
          <BrandLogo to="/" />
        </div>

        <div className="relative z-10 max-w-md flex flex-col gap-3">
          <p className="font-headline text-display-lg uppercase text-on-surface leading-none">
            CONSISTENCY <span className="text-primary">BEATS</span> INTENSITY.
          </p>
          <p className="font-body text-body-md text-on-surface-muted">
            Sign in or create your FitZone profile to manage memberships, track renewals, and unlock full access to our club.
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
