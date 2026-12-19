import { useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { Lock, Mail, Phone, User } from 'lucide-react';
import toast from 'react-hot-toast';
import SectionHeading from '../../components/common/SectionHeading';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { useAuth } from '../../hooks/useAuth';
import {
  buildAuthSwitchPath,
  resolveSignupRedirectTarget,
} from '../../utils/authRedirect';

export default function SignupPage() {
  const { register, isAuthenticated, user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const selectedPlan = searchParams.get('plan');

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const redirectTarget = resolveSignupRedirectTarget({
    planParam: selectedPlan,
    fromLocation: location.state?.from,
    userRole: user?.role,
  });

  if (authLoading) {
    return <Loading label="Checking session..." />;
  }

  if (isAuthenticated) {
    return <Navigate to={redirectTarget} replace />;
  }

  function handleChange(field) {
    return (event) => {
      const value = event.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
      if (errors[field]) {
        setErrors((prev) => ({ ...prev, [field]: '' }));
      }
    };
  }

  function validate() {
    const nextErrors = {};
    if (!form.name.trim() || form.name.trim().length < 2) {
      nextErrors.name = 'Full name must be at least 2 characters.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!form.phone.trim() || !/^[+\d\s()-]{7,20}$/.test(form.phone.trim())) {
      nextErrors.phone = 'Please enter a valid phone number.';
    }
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
      nextErrors.password = 'Use at least 8 characters with letters and numbers.';
    }
    if (form.confirmPassword !== form.password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }
    return nextErrors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    try {
      const registeredUser = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      });
      toast.success('Account created! Welcome to FitZone.');
      navigate(
        resolveSignupRedirectTarget({
          planParam: selectedPlan,
          fromLocation: location.state?.from,
          userRole: registeredUser?.role,
        }),
        { replace: true }
      );
    } catch (error) {
      const apiErrors = error?.response?.data?.errors;
      if (Array.isArray(apiErrors) && apiErrors.length > 0) {
        const mapped = {};
        apiErrors.forEach((item) => {
          if (item.field) mapped[item.field] = item.message;
        });
        setErrors(mapped);
      }
      toast.error(error?.normalizedMessage || 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-7">
      <SectionHeading
        title="CREATE"
        highlight="ACCOUNT"
        subtitle="Join FitZone and unlock full access to our club."
        as="h1"
        size="lg"
      />

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Input
          label="Full Name"
          type="text"
          required
          autoComplete="name"
          icon={User}
          placeholder="Arjun Mehta"
          value={form.name}
          onChange={handleChange('name')}
          error={errors.name}
        />

        <Input
          label="Email Address"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          icon={Mail}
          placeholder="arjun@fitzone.in"
          value={form.email}
          onChange={handleChange('email')}
          error={errors.email}
        />

        <Input
          label="Phone Number"
          type="tel"
          required
          autoComplete="tel"
          inputMode="tel"
          icon={Phone}
          placeholder="+91 98450 12345"
          value={form.phone}
          onChange={handleChange('phone')}
          error={errors.phone}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Password"
            type="password"
            required
            autoComplete="new-password"
            icon={Lock}
            placeholder="••••••••"
            value={form.password}
            onChange={handleChange('password')}
            error={errors.password}
          />

          <Input
            label="Confirm Password"
            type="password"
            required
            autoComplete="new-password"
            icon={Lock}
            placeholder="••••••••"
            value={form.confirmPassword}
            onChange={handleChange('confirmPassword')}
            error={errors.confirmPassword}
          />
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          loading={submitting}
          className="mt-2"
        >
          Create Account
        </Button>
      </form>

      <p className="font-body text-body-sm text-on-surface-muted text-center">
        Already a member?{' '}
        <Link
          to={buildAuthSwitchPath('/login', {
            planParam: selectedPlan,
            fromLocation: location.state?.from,
          })}
          state={location.state}
          className="font-label text-label-lg text-primary hover:underline"
        >
          Log in here
        </Link>
      </p>
    </div>
  );
}
