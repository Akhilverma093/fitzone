import { Link } from 'react-router-dom';
import { Lock, Mail, Phone, User } from 'lucide-react';
import SectionHeading from '../../components/common/SectionHeading';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function SignupPage() {
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading
        title="CREATE"
        highlight="ACCOUNT"
        subtitle="Registration placeholder — authentication logic will be wired in Phase 4."
        as="h1"
        size="lg"
      />
      <form className="flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
        <Input label="Full Name" type="text" icon={User} placeholder="Arjun Mehta" />
        <Input label="Email Address" type="email" icon={Mail} placeholder="arjun@fitzone.in" />
        <Input label="Phone Number" type="tel" icon={Phone} placeholder="+91 98450 12345" />
        <Input label="Password" type="password" icon={Lock} placeholder="••••••••" />
        <Button type="submit" variant="primary" size="lg" fullWidth>
          Create Account
        </Button>
      </form>
      <p className="font-body text-body-sm text-on-surface-muted text-center">
        Already a member?{' '}
        <Link to="/login" className="font-label text-label-lg text-primary hover:underline">
          Log in here
        </Link>
      </p>
    </div>
  );
}
