import { Link } from 'react-router-dom';
import { Lock, Mail } from 'lucide-react';
import SectionHeading from '../../components/common/SectionHeading';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function LoginPage() {
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading
        title="WELCOME"
        highlight="BACK"
        subtitle="Login placeholder — authentication logic will be wired in Phase 4."
        as="h1"
        size="lg"
      />
      <form className="flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
        <Input label="Email Address" type="email" icon={Mail} placeholder="arjun@fitzone.in" />
        <Input label="Password" type="password" icon={Lock} placeholder="Enter your password" />
        <div className="flex justify-end">
          <Link to="/forgot-password" className="font-label text-label-md text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" variant="primary" size="lg" fullWidth>
          Login
        </Button>
      </form>
      <p className="font-body text-body-sm text-on-surface-muted text-center">
        New to FitZone?{' '}
        <Link to="/signup" className="font-label text-label-lg text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
