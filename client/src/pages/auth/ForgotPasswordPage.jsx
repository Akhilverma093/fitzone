import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import SectionHeading from '../../components/common/SectionHeading';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function ForgotPasswordPage() {
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading
        title="FORGOT"
        highlight="PASSWORD"
        subtitle="Forgot password placeholder — email reset flow will be wired in Phase 4."
        as="h1"
        size="lg"
      />
      <form className="flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
        <Input label="Email Address" type="email" icon={Mail} placeholder="arjun@fitzone.in" />
        <Button type="submit" variant="primary" size="lg" fullWidth>
          Send Reset Link
        </Button>
      </form>
      <p className="font-body text-body-sm text-on-surface-muted text-center">
        Remembered your password?{' '}
        <Link to="/login" className="font-label text-label-lg text-primary hover:underline">
          Back to Login
        </Link>
      </p>
    </div>
  );
}
