import { useContext, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, Lock } from 'lucide-react';
import toast from 'react-hot-toast';
import SectionHeading from '../../components/common/SectionHeading';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { AuthContext } from '../../context/AuthContext';
import { authService } from '../../services/authService';

export default function ResetPasswordPage() {
  const { token: paramToken } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const auth = useContext(AuthContext);

  const token = paramToken || searchParams.get('token') || '';

  const [form, setForm] = useState({
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (!token) {
    return (
      <div className="flex flex-col gap-6">
        <SectionHeading
          title="RESET"
          highlight="PASSWORD"
          subtitle="This password reset link is missing a valid token."
          as="h1"
          size="lg"
        />
        <div className="bg-surface-card border border-error/40 rounded-md p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3 text-error">
            <AlertCircle className="w-6 h-6 shrink-0" aria-hidden="true" />
            <p className="font-title text-title-md text-on-surface">
              Invalid Reset Link
            </p>
          </div>
          <p className="font-body text-body-sm text-on-surface-muted">
            Please request a fresh password reset link to continue.
          </p>
          <Button to="/forgot-password" variant="primary" fullWidth>
            Request New Reset Link
          </Button>
        </div>
      </div>
    );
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
      const data = await authService.resetPassword(token, {
        password: form.password,
      });
      const notice = {
        type: 'success',
        message:
          'Password reset successful and active sessions signed out. Please log in with your new password.',
      };
      auth?.clearSession?.({ broadcast: true, notice });
      toast.success(data.message || 'Password updated successfully.');
      navigate('/login', { replace: true, state: { authNotice: notice } });
    } catch (error) {
      toast.error(error?.normalizedMessage || 'Invalid or expired reset link.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-7">
      <SectionHeading
        title="RESET"
        highlight="PASSWORD"
        subtitle="Set a strong new password for your FitZone account."
        as="h1"
        size="lg"
      />

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <Input
          label="New Password"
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
          label="Confirm New Password"
          type="password"
          required
          autoComplete="new-password"
          icon={Lock}
          placeholder="••••••••"
          value={form.confirmPassword}
          onChange={handleChange('confirmPassword')}
          error={errors.confirmPassword}
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          loading={submitting}
        >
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
