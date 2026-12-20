import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Phone,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import toast from 'react-hot-toast';
import SectionHeading from '../../components/common/SectionHeading';
import DashboardModal from '../../components/dashboard/DashboardModal';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Loading from '../../components/ui/Loading';
import StatusBadge from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { userService } from '../../services/userService';
import { formatDate } from '../../utils/formatters';
import {
  hasProfileChanges,
  validatePasswordForm,
  validateProfileForm,
} from '../../utils/userValidators';

const INITIAL_PASSWORD_FORM = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

function mapFieldErrors(apiErrors) {
  if (!Array.isArray(apiErrors)) return {};
  const mapped = {};
  apiErrors.forEach((item) => {
    if (item?.field && item?.message && !mapped[item.field]) {
      mapped[item.field] = item.message;
    }
  });
  return mapped;
}

export default function UserProfilePage() {
  const { refreshUser, logoutAll, clearSession } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [profileForm, setProfileForm] = useState({ name: '', phone: '' });
  const [profileErrors, setProfileErrors] = useState({});
  const [profileBanner, setProfileBanner] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwordForm, setPasswordForm] = useState(INITIAL_PASSWORD_FORM);
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordBanner, setPasswordBanner] = useState(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [logoutAllError, setLogoutAllError] = useState('');
  const logoutAllLockRef = useRef(false);

  const syncFormWithProfile = useCallback((userDoc) => {
    setProfileForm({
      name: userDoc?.name || '',
      phone: userDoc?.phone || '',
    });
    setProfileErrors({});
  }, []);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await userService.getProfile();
      const loadedUser = data?.user || null;
      setProfile(loadedUser);
      syncFormWithProfile(loadedUser);
    } catch (error) {
      setLoadError(
        error?.normalizedMessage || 'Unable to load your profile right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [syncFormWithProfile]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  if (loading) {
    return <Loading label="Loading member profile..." />;
  }

  if (loadError) {
    function handleOpenLogoutAllModal() {
    setLogoutAllError('');
    setLogoutAllOpen(true);
  }

  function handleCloseLogoutAllModal() {
    if (loggingOutAll) return;
    setLogoutAllError('');
    setLogoutAllOpen(false);
  }

  async function handleConfirmLogoutAll() {
    if (logoutAllLockRef.current || loggingOutAll) return;
    logoutAllLockRef.current = true;
    setLoggingOutAll(true);
    setLogoutAllError('');

    try {
      if (typeof logoutAll !== 'function') {
        throw new Error('Global logout service is unavailable.');
      }
      await logoutAll();
      setLogoutAllOpen(false);
      const notice = {
        type: 'info',
        message:
          'You have been signed out from all devices. Please log in again.',
      };
      toast.success('Signed out from all devices.');
      navigate('/login', {
        replace: true,
        state: { authNotice: notice },
      });
    } catch (error) {
      const message =
        error?.normalizedMessage ||
        error?.message ||
        'Unable to sign out from all devices right now.';
      setLogoutAllError(message);
      toast.error(message);
    } finally {
      setLoggingOutAll(false);
      logoutAllLockRef.current = false;
    }
  }

  return (
      <div
        role="alert"
        className="bg-surface-card border border-error/40 rounded-md p-8 flex flex-col items-start gap-4"
      >
        <p className="font-body text-body-md text-on-surface">{loadError}</p>
        <Button type="button" variant="secondary" onClick={loadProfile}>
          Retry
        </Button>
      </div>
    );
  }

  if (!profile) {
    function handleOpenLogoutAllModal() {
    setLogoutAllError('');
    setLogoutAllOpen(true);
  }

  function handleCloseLogoutAllModal() {
    if (loggingOutAll) return;
    setLogoutAllError('');
    setLogoutAllOpen(false);
  }

  async function handleConfirmLogoutAll() {
    if (logoutAllLockRef.current || loggingOutAll) return;
    logoutAllLockRef.current = true;
    setLoggingOutAll(true);
    setLogoutAllError('');

    try {
      if (typeof logoutAll !== 'function') {
        throw new Error('Global logout service is unavailable.');
      }
      await logoutAll();
      setLogoutAllOpen(false);
      const notice = {
        type: 'info',
        message:
          'You have been signed out from all devices. Please log in again.',
      };
      toast.success('Signed out from all devices.');
      navigate('/login', {
        replace: true,
        state: { authNotice: notice },
      });
    } catch (error) {
      const message =
        error?.normalizedMessage ||
        error?.message ||
        'Unable to sign out from all devices right now.';
      setLogoutAllError(message);
      toast.error(message);
    } finally {
      setLoggingOutAll(false);
      logoutAllLockRef.current = false;
    }
  }

  return (
      <div className="bg-surface-card border border-outline rounded-md p-8 flex flex-col items-start gap-4">
        <p className="font-body text-body-md text-on-surface-muted">
          No profile information is available for this account.
        </p>
        <Button type="button" variant="secondary" onClick={loadProfile}>
          Reload Profile
        </Button>
      </div>
    );
  }

  const isProfileDirty = hasProfileChanges(profile, profileForm);

  function handleProfileFieldChange(field) {
    function handleOpenLogoutAllModal() {
    setLogoutAllError('');
    setLogoutAllOpen(true);
  }

  function handleCloseLogoutAllModal() {
    if (loggingOutAll) return;
    setLogoutAllError('');
    setLogoutAllOpen(false);
  }

  async function handleConfirmLogoutAll() {
    if (logoutAllLockRef.current || loggingOutAll) return;
    logoutAllLockRef.current = true;
    setLoggingOutAll(true);
    setLogoutAllError('');

    try {
      if (typeof logoutAll !== 'function') {
        throw new Error('Global logout service is unavailable.');
      }
      await logoutAll();
      setLogoutAllOpen(false);
      const notice = {
        type: 'info',
        message:
          'You have been signed out from all devices. Please log in again.',
      };
      toast.success('Signed out from all devices.');
      navigate('/login', {
        replace: true,
        state: { authNotice: notice },
      });
    } catch (error) {
      const message =
        error?.normalizedMessage ||
        error?.message ||
        'Unable to sign out from all devices right now.';
      setLogoutAllError(message);
      toast.error(message);
    } finally {
      setLoggingOutAll(false);
      logoutAllLockRef.current = false;
    }
  }

  return (event) => {
      const { value } = event.target;
      setProfileForm((prev) => ({ ...prev, [field]: value }));
      if (profileErrors[field]) {
        setProfileErrors((prev) => ({ ...prev, [field]: '' }));
      }
      if (profileBanner) {
        setProfileBanner(null);
      }
    };
  }

  function handleProfileCancel() {
    syncFormWithProfile(profile);
    setProfileBanner(null);
  }

  async function handleProfileSubmit(event) {
    event.preventDefault();
    if (savingProfile || !hasProfileChanges(profile, profileForm)) {
      return;
    }

    const validationErrors = validateProfileForm(profileForm);
    if (Object.keys(validationErrors).length > 0) {
      setProfileErrors(validationErrors);
      return;
    }

    setSavingProfile(true);
    setProfileBanner(null);

    try {
      const payload = {
        name: profileForm.name.trim(),
        phone: profileForm.phone.trim(),
      };
      const data = await userService.updateProfile(payload);
      const updatedUser = data?.user || { ...profile, ...payload };

      setProfile(updatedUser);
      syncFormWithProfile(updatedUser);

      const successMessage = data?.message || 'Profile updated successfully.';
      setProfileBanner({ type: 'success', text: successMessage });
      toast.success(successMessage);

      try {
        await refreshUser();
      } catch {
        // Keep updated local profile state and success feedback if session refresh fails
      }
    } catch (error) {
      const fieldErrors = mapFieldErrors(error?.response?.data?.errors);
      if (Object.keys(fieldErrors).length > 0) {
        setProfileErrors(fieldErrors);
      }
      const message =
        error?.normalizedMessage || 'Unable to update your profile.';
      setProfileBanner({ type: 'error', text: message });
      toast.error(message);
    } finally {
      setSavingProfile(false);
    }
  }

  function handlePasswordFieldChange(field) {
    function handleOpenLogoutAllModal() {
    setLogoutAllError('');
    setLogoutAllOpen(true);
  }

  function handleCloseLogoutAllModal() {
    if (loggingOutAll) return;
    setLogoutAllError('');
    setLogoutAllOpen(false);
  }

  async function handleConfirmLogoutAll() {
    if (logoutAllLockRef.current || loggingOutAll) return;
    logoutAllLockRef.current = true;
    setLoggingOutAll(true);
    setLogoutAllError('');

    try {
      if (typeof logoutAll !== 'function') {
        throw new Error('Global logout service is unavailable.');
      }
      await logoutAll();
      setLogoutAllOpen(false);
      const notice = {
        type: 'info',
        message:
          'You have been signed out from all devices. Please log in again.',
      };
      toast.success('Signed out from all devices.');
      navigate('/login', {
        replace: true,
        state: { authNotice: notice },
      });
    } catch (error) {
      const message =
        error?.normalizedMessage ||
        error?.message ||
        'Unable to sign out from all devices right now.';
      setLogoutAllError(message);
      toast.error(message);
    } finally {
      setLoggingOutAll(false);
      logoutAllLockRef.current = false;
    }
  }

  return (event) => {
      const { value } = event.target;
      setPasswordForm((prev) => ({ ...prev, [field]: value }));
      if (passwordErrors[field]) {
        setPasswordErrors((prev) => ({ ...prev, [field]: '' }));
      }
      if (passwordBanner) {
        setPasswordBanner(null);
      }
    };
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    if (savingPassword) {
      return;
    }

    const validationErrors = validatePasswordForm(passwordForm);
    if (Object.keys(validationErrors).length > 0) {
      setPasswordErrors(validationErrors);
      return;
    }

    setSavingPassword(true);
    setPasswordBanner(null);

    try {
      const data = await userService.changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
        confirmPassword: passwordForm.confirmPassword,
      });

      setPasswordForm(INITIAL_PASSWORD_FORM);
      setPasswordErrors({});

      const reauthNotice = {
        type: 'success',
        message:
          'Password updated and active sessions signed out. Please log in with your new password.',
      };
      const successMessage =
        data?.message
          ? `${data.message} Please log in with your new password.`
          : reauthNotice.message;

      clearSession?.({ broadcast: true, notice: reauthNotice });
      setPasswordBanner({ type: 'success', text: successMessage });
      toast.success(successMessage);
      navigate('/login', {
        replace: true,
        state: { authNotice: reauthNotice },
      });
    } catch (error) {
      const fieldErrors = mapFieldErrors(error?.response?.data?.errors);
      if (Object.keys(fieldErrors).length > 0) {
        setPasswordErrors(fieldErrors);
      }
      const message =
        error?.normalizedMessage || 'Unable to change your password.';
      setPasswordBanner({ type: 'error', text: message });
      toast.error(message);
    } finally {
      setSavingPassword(false);
    }
  }

  function handleOpenLogoutAllModal() {
    setLogoutAllError('');
    setLogoutAllOpen(true);
  }

  function handleCloseLogoutAllModal() {
    if (loggingOutAll) return;
    setLogoutAllError('');
    setLogoutAllOpen(false);
  }

  async function handleConfirmLogoutAll() {
    if (logoutAllLockRef.current || loggingOutAll) return;
    logoutAllLockRef.current = true;
    setLoggingOutAll(true);
    setLogoutAllError('');

    try {
      if (typeof logoutAll !== 'function') {
        throw new Error('Global logout service is unavailable.');
      }
      await logoutAll();
      setLogoutAllOpen(false);
      const notice = {
        type: 'info',
        message:
          'You have been signed out from all devices. Please log in again.',
      };
      toast.success('Signed out from all devices.');
      navigate('/login', {
        replace: true,
        state: { authNotice: notice },
      });
    } catch (error) {
      const message =
        error?.normalizedMessage ||
        error?.message ||
        'Unable to sign out from all devices right now.';
      setLogoutAllError(message);
      toast.error(message);
    } finally {
      setLoggingOutAll(false);
      logoutAllLockRef.current = false;
    }
  }

  return (
    <>
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline pb-6">
        <SectionHeading
          eyebrow="Member Dashboard"
          title="MY"
          highlight="PROFILE"
          subtitle="Manage your personal contact information and account security."
          as="h1"
          size="lg"
        />
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge
            status={profile.isActive ? 'active' : 'suspended'}
            compact
          />
          <StatusBadge status={profile.role || 'user'} compact />
        </div>
      </header>

      <section
        aria-label="Account summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <article className="bg-surface-card border border-outline rounded-md p-5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-on-surface-muted">
            <span className="font-label text-label-md uppercase">
              Member Since
            </span>
            <Calendar className="w-4 h-4 text-primary" aria-hidden="true" />
          </div>
          <p className="font-headline text-headline-sm text-on-surface tabular-nums">
            {formatDate(profile.createdAt)}
          </p>
        </article>

        <article className="bg-surface-card border border-outline rounded-md p-5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-on-surface-muted">
            <span className="font-label text-label-md uppercase">
              Account Status
            </span>
            <ShieldCheck className="w-4 h-4 text-primary" aria-hidden="true" />
          </div>
          <div>
            <StatusBadge
              status={profile.isActive ? 'active' : 'suspended'}
              compact
            />
          </div>
        </article>

        <article className="bg-surface-card border border-outline rounded-md p-5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-on-surface-muted">
            <span className="font-label text-label-md uppercase">
              Account Role
            </span>
            <User className="w-4 h-4 text-primary" aria-hidden="true" />
          </div>
          <div>
            <StatusBadge status={profile.role || 'user'} />
          </div>
        </article>

        <article className="bg-surface-card border border-outline rounded-md p-5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-on-surface-muted">
            <span className="font-label text-label-md uppercase">
              Last Updated
            </span>
            <CheckCircle2 className="w-4 h-4 text-primary" aria-hidden="true" />
          </div>
          <p className="font-headline text-headline-sm text-on-surface tabular-nums">
            {formatDate(profile.updatedAt)}
          </p>
        </article>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <section
          aria-labelledby="personal-info-heading"
          className="bg-surface-card border border-outline rounded-md p-6 md:p-8 flex flex-col gap-6"
        >
          <div className="flex flex-col gap-1 border-b border-outline pb-4">
            <h2
              id="personal-info-heading"
              className="font-headline text-headline-md uppercase text-on-surface"
            >
              Personal Information
            </h2>
            <p className="font-body text-body-sm text-on-surface-muted">
              Keep your name and contact number up to date for gym check-ins and
              membership notices.
            </p>
          </div>

          {profileBanner ? (
            <div
              role={profileBanner.type === 'error' ? 'alert' : 'status'}
              className={
                profileBanner.type === 'success'
                  ? 'rounded border border-primary/40 bg-primary-container px-4 py-3 font-body text-body-sm text-on-primary-container'
                  : 'rounded border border-error/40 bg-error/15 px-4 py-3 font-body text-body-sm text-error'
              }
            >
              {profileBanner.text}
            </div>
          ) : null}

          <form
            onSubmit={handleProfileSubmit}
            noValidate
            className="flex flex-col gap-5"
          >
            <Input
              label="Full Name"
              name="name"
              type="text"
              icon={User}
              value={profileForm.name}
              onChange={handleProfileFieldChange('name')}
              placeholder="Enter your full name"
              autoComplete="name"
              required
              error={profileErrors.name}
            />

            <Input
              label="Email Address"
              name="email"
              type="email"
              icon={Mail}
              value={profile.email || ''}
              readOnly
              disabled
              inputClassName="bg-surface-secondary text-on-surface-muted cursor-not-allowed opacity-80"
              helperText="Your email address is verified for login and cannot be edited here."
            />

            <Input
              label="Phone Number"
              name="phone"
              type="tel"
              icon={Phone}
              value={profileForm.phone}
              onChange={handleProfileFieldChange('phone')}
              placeholder="+91 98765 43210"
              autoComplete="tel"
              error={profileErrors.phone}
              helperText="Enter 7 to 20 characters using digits, +, spaces, or hyphens."
            />

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2">
              <Button
                type="submit"
                loading={savingProfile}
                disabled={!isProfileDirty || savingProfile}
              >
                Save Changes
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={handleProfileCancel}
                disabled={!isProfileDirty || savingProfile}
              >
                Cancel
              </Button>
            </div>
          </form>
        </section>

        <section
          aria-labelledby="change-password-heading"
          className="bg-surface-card border border-outline rounded-md p-6 md:p-8 flex flex-col gap-6"
        >
          <div className="flex flex-col gap-1 border-b border-outline pb-4">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              <h2
                id="change-password-heading"
                className="font-headline text-headline-md uppercase text-on-surface"
              >
                Change Password
              </h2>
            </div>
            <p className="font-body text-body-sm text-on-surface-muted">
              Choose a strong password you do not use elsewhere to protect your
              FitZone account.
            </p>
          </div>

          {passwordBanner ? (
            <div
              role={passwordBanner.type === 'error' ? 'alert' : 'status'}
              className={
                passwordBanner.type === 'success'
                  ? 'rounded border border-primary/40 bg-primary-container px-4 py-3 font-body text-body-sm text-on-primary-container'
                  : 'rounded border border-error/40 bg-error/15 px-4 py-3 font-body text-body-sm text-error'
              }
            >
              {passwordBanner.text}
            </div>
          ) : null}

          <form
            onSubmit={handlePasswordSubmit}
            noValidate
            className="flex flex-col gap-5"
          >
            <Input
              label="Current Password"
              name="currentPassword"
              type="password"
              icon={Lock}
              value={passwordForm.currentPassword}
              onChange={handlePasswordFieldChange('currentPassword')}
              placeholder="Enter current password"
              autoComplete="current-password"
              required
              error={passwordErrors.currentPassword}
            />

            <Input
              label="New Password"
              name="newPassword"
              type="password"
              icon={Lock}
              value={passwordForm.newPassword}
              onChange={handlePasswordFieldChange('newPassword')}
              placeholder="Enter new password"
              autoComplete="new-password"
              required
              error={passwordErrors.newPassword}
              helperText="Use at least 8 characters with both letters and numbers."
            />

            <Input
              label="Confirm New Password"
              name="confirmPassword"
              type="password"
              icon={Lock}
              value={passwordForm.confirmPassword}
              onChange={handlePasswordFieldChange('confirmPassword')}
              placeholder="Re-enter new password"
              autoComplete="new-password"
              required
              error={passwordErrors.confirmPassword}
            />

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2">
              <Button
                type="submit"
                loading={savingPassword}
                disabled={savingPassword}
              >
                Update Password
              </Button>
            </div>
          </form>
        </section>
      </div>

      <section
        aria-labelledby="session-security-heading"
        className="bg-surface-card border border-outline rounded-md p-6 md:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6"
      >
        <div className="flex flex-col gap-1.5 max-w-2xl">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <h2
              id="session-security-heading"
              className="font-headline text-headline-md uppercase text-on-surface"
            >
              Session Security
            </h2>
          </div>
          <p className="font-body text-body-sm text-on-surface-muted">
            Sign out from all browsers and devices where your FitZone account is
            currently active. Use this if you logged in on a shared device.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          icon={LogOut}
          onClick={handleOpenLogoutAllModal}
          className="shrink-0"
        >
          Log Out All Devices
        </Button>
      </section>

      <DashboardModal
        open={logoutAllOpen}
        onClose={handleCloseLogoutAllModal}
        title="Log Out All Devices"
        subtitle="Revoke all active FitZone sessions across your devices."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={handleCloseLogoutAllModal}
              disabled={loggingOutAll}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={loggingOutAll}
              disabled={loggingOutAll}
              onClick={handleConfirmLogoutAll}
            >
              Confirm Logout All
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="font-body text-body-md text-on-surface-muted">
            This will immediately end your current session as well as any active
            sessions on your other phones, tablets, or browsers. You will be
            redirected to the login page.
          </p>
          {logoutAllError ? (
            <div
              role="alert"
              className="rounded border border-error/40 bg-error/15 px-4 py-3 font-body text-body-sm text-error"
            >
              {logoutAllError}
            </div>
          ) : null}
        </div>
      </DashboardModal>
    </>
  );
}
