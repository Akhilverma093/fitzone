import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import SectionHeading from '../../components/common/SectionHeading';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function ResetPasswordPage() {
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading
        title="RESET"
        highlight="PASSWORD"
        subtitle="Reset password placeholder — token verification will be wired in Phase 4."
        as="h1"
        size="lg"
      />
      <form className="flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
        <Input label="New Password" type="password" icon={Lock} placeholder="••••••••" />
        <Input label="Confirm New Password" type="password" icon={Lock} placeholder="••••••••" />
        <Button type="submit" variant="primary" size="lg" fullWidth>
          Update Password
        </Button>
      </form>
      <p className="font-body text-body-sm text-on-surface-muted text-center">
        <Link to="/login" className="font-label text-label-lg text-primary hover:underline">
          Back to Login
        </Link>
      </p>
    </div>
  );
}
