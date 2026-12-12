import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import SectionHeading from '../../components/common/SectionHeading';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { authService } from '../../services/authService';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const data = await authService.forgotPassword({ email: email.trim() });
      const msg =
        data.message ||
        'If an account exists for that email, password reset instructions have been sent.';
      setSubmittedMessage(msg);
      toast.success('Reset instructions dispatched.');
    } catch (err) {
      toast.error(err?.normalizedMessage || 'Could not process request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-7">
      <SectionHeading
        title="FORGOT"
        highlight="PASSWORD"
        subtitle="Enter your registered email and we will send you a password reset link."
        as="h1"
        size="lg"
      />

      {submittedMessage ? (
        <div className="bg-surface-card border border-primary/40 rounded-md p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3 text-primary">
            <CheckCircle2 className="w-6 h-6 shrink-0" aria-hidden="true" />
            <h2 className="font-title text-title-md text-on-surface">
              Check Your Inbox
            </h2>
          </div>
          <p className="font-body text-body-sm text-on-surface-muted">
            {submittedMessage}
          </p>
          <Button to="/login" variant="primary" size="md" fullWidth>
            Return to Login
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
          <Input
            label="Email Address"
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            icon={Mail}
            placeholder="arjun@fitzone.in"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError('');
            }}
            error={error}
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
          >
            Send Reset Link
          </Button>
        </form>
      )}

      <p className="font-body text-body-sm text-on-surface-muted text-center">
        Remembered your password?{' '}
        <Link to="/login" className="font-label text-label-lg text-primary hover:underline">
          Back to Login
        </Link>
      </p>
    </div>
  );
}
