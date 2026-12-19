import { Link } from 'react-router-dom';
import BrandLogo from '../common/BrandLogo';
import Container from '../common/Container';
import { CONTACT_DETAILS } from '../../data/publicData';

export default function Footer() {
  return (
    <footer className="bg-surface-secondary border-t border-outline">
      <Container className="py-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
        <div className="flex flex-col gap-4">
          <BrandLogo to="/" size="sm" />
          <p className="font-body text-body-sm text-on-surface-muted">
            Modern athletic strength and conditioning club in Hamirpur, Himachal Pradesh. Open daily 5:00 AM – 11:00 PM.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="font-label text-label-md uppercase tracking-wider text-on-surface">
            Navigation
          </h3>
          <Link to="/about" className="font-body text-body-sm text-on-surface-muted hover:text-primary transition-colors">
            About FitZone
          </Link>
          <Link to="/services" className="font-body text-body-sm text-on-surface-muted hover:text-primary transition-colors">
            Training Services
          </Link>
          <Link to="/trainers" className="font-body text-body-sm text-on-surface-muted hover:text-primary transition-colors">
            Our Trainers
          </Link>
          <Link to="/membership" className="font-body text-body-sm text-on-surface-muted hover:text-primary transition-colors">
            Membership Plans
          </Link>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="font-label text-label-md uppercase tracking-wider text-on-surface">
            Member Portal
          </h3>
          <Link to="/login" className="font-body text-body-sm text-on-surface-muted hover:text-primary transition-colors">
            Member Login
          </Link>
          <Link to="/signup" className="font-body text-body-sm text-on-surface-muted hover:text-primary transition-colors">
            Create Account
          </Link>
          <Link to="/dashboard" className="font-body text-body-sm text-on-surface-muted hover:text-primary transition-colors">
            Member Dashboard
          </Link>
          <Link to="/admin" className="font-body text-body-sm text-on-surface-muted hover:text-primary transition-colors">
            Admin Console
          </Link>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="font-label text-label-md uppercase tracking-wider text-on-surface">
            Contact
          </h3>
          <p className="font-body text-body-sm text-on-surface-muted">
            {CONTACT_DETAILS.address}
          </p>
          <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
            {CONTACT_DETAILS.phone}
          </p>
          <p className="font-body text-body-sm text-primary">{CONTACT_DETAILS.email}</p>
        </div>
      </Container>

      <div className="border-t border-outline">
        <Container className="py-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="font-body text-body-sm text-on-surface-muted">
            © 2026 FitZone Fitness Pvt. Ltd. All rights reserved.
          </p>
          <div className="flex items-center gap-6">
            <Link to="/contact" className="font-body text-body-sm text-on-surface-muted hover:text-primary transition-colors">
              Privacy Policy
            </Link>
            <Link to="/contact" className="font-body text-body-sm text-on-surface-muted hover:text-primary transition-colors">
              Terms of Service
            </Link>
          </div>
        </Container>
      </div>
    </footer>
  );
}
