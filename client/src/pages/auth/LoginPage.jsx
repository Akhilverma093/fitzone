import { useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { Lock, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import SectionHeading from '../../components/common/SectionHeading';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { useAuth } from '../../hooks/useAuth';
import {
  buildAuthSwitchPath,
  resolveLoginRedirectTarget,
} from '../../utils/authRedirect';

export default function LoginPage() {
  const {
    login,
    isAuthenticated,
    user,
    loading: authLoading,
    sessionNotice,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const selectedPlan = searchParams.get('plan');
  const activeNotice = location.state?.authNotice || sessionNotice || null;

  const [form, setForm] = useState({
    email: '',
    password: '',
    rememberMe: false,
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (authLoading) {
    return <Loading label="Checking session..." />;
  }

  if (isAuthenticated) {
    const defaultTarget = resolveLoginRedirectTarget({
      fromLocation: location.state?.from,
      planParam: selectedPlan,
      userRole: user?.role,
    });
    return <Navigate to={defaultTarget} replace />;
  }

  function handleChange(field) {
    return (event) => {
      const value = field === 'rememberMe' ? event.target.checked : event.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
      if (errors[field]) {
        setErrors((prev) => ({ ...prev, [field]: '' }));
      }
    };
  }

  function validate() {
    const nextErrors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!form.password) {
      nextErrors.password = 'Password is required.';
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
      const loggedInUser = await login({
        email: form.email.trim(),
        password: form.password,
        rememberMe: form.rememberMe,
      });
      toast.success(`Welcome back, ${loggedInUser.name}!`);

      const target = resolveLoginRedirectTarget({
        fromLocation: location.state?.from,
        planParam: selectedPlan,
        userRole: loggedInUser?.role,
      });
      navigate(target, { replace: true });
    } catch (error) {
      const apiErrors = error?.response?.data?.errors;
      if (Array.isArray(apiErrors) && apiErrors.length > 0) {
        const mapped = {};
        apiErrors.forEach((item) => {
          if (item.field) mapped[item.field] = item.message;
        });
        setErrors(mapped);
      }
      toast.error(error?.normalizedMessage || 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-7">
      <SectionHeading
        title="WELCOME"
        highlight="BACK"
        subtitle="Log in to your FitZone member account."
        as="h1"
        size="lg"
      />

      {activeNotice?.message ? (
        <div
          role={activeNotice.type === 'error' ? 'alert' : 'status'}
          className={
            activeNotice.type === 'error'
              ? 'rounded border border-error/40 bg-error/15 px-4 py-3 font-body text-body-sm text-error'
              : 'rounded border border-primary/40 bg-primary-container px-4 py-3 font-body text-body-sm text-on-primary-container'
          }
        >
          {activeNotice.message}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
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
          label="Password"
          type="password"
          required
          autoComplete="current-password"
          icon={Lock}
          placeholder="Enter your password"
          value={form.password}
          onChange={handleChange('password')}
          error={errors.password}
        />

        <div className="flex items-center justify-between gap-4">
          <label className="inline-flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={form.rememberMe}
              onChange={handleChange('rememberMe')}
              className="rounded bg-surface-card border-outline text-primary focus:ring-primary"
            />
            <span className="font-body text-body-sm text-on-surface-muted">
              Remember me
            </span>
          </label>

          <Link
            to="/forgot-password"
            className="font-label text-label-md text-primary hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          loading={submitting}
        >
          Login
        </Button>
      </form>

      <p className="font-body text-body-sm text-on-surface-muted text-center">
        New to FitZone?{' '}
        <Link
          to={buildAuthSwitchPath('/signup', {
            planParam: selectedPlan,
            fromLocation: location.state?.from,
          })}
          state={location.state}
          className="font-label text-label-lg text-primary hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
