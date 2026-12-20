import { useRef, useState } from 'react';
import { Mail, MapPin, Navigation, Phone } from 'lucide-react';
import toast from 'react-hot-toast';
import Container from '../../components/common/Container';
import SectionHeading from '../../components/common/SectionHeading';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { CONTACT_DETAILS } from '../../data/publicData';
import { contactService } from '../../services/contactService';

const PHONE_REGEX = /^[+\d\s()-]{7,20}$/;

const INITIAL_FORM = {
  fullName: '',
  phone: '',
  email: '',
  message: '',
};

export default function ContactPage() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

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
    const trimmedName = form.fullName.trim();
    const trimmedPhone = form.phone.trim();
    const trimmedEmail = form.email.trim();
    const trimmedMessage = form.message.trim();

    if (trimmedName.length < 2) {
      nextErrors.fullName = 'Please enter your full name (at least 2 characters).';
    } else if (trimmedName.length > 80) {
      nextErrors.fullName = 'Full name cannot exceed 80 characters.';
    }

    if (!PHONE_REGEX.test(trimmedPhone)) {
      nextErrors.phone = 'Please enter a valid phone number.';
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    if (trimmedMessage.length < 10) {
      nextErrors.message = 'Please enter a message (at least 10 characters).';
    } else if (trimmedMessage.length > 2000) {
      nextErrors.message = 'Message cannot exceed 2000 characters.';
    }

    return nextErrors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitLockRef.current || submitting) {
      return;
    }

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      toast.error('Please fix the highlighted fields.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const data = await contactService.submitInquiry({
        name: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        message: form.message.trim(),
      });
      setForm(INITIAL_FORM);
      setErrors({});
      toast.success(
        data?.message ||
          'Inquiry received! Our FitZone team will contact you shortly.'
      );
    } catch (error) {
      const apiErrors = error?.response?.data?.errors;
      if (Array.isArray(apiErrors) && apiErrors.length > 0) {
        const mapped = {};
        apiErrors.forEach((item) => {
          if (!item?.field || !item?.message) return;
          const targetField = item.field === 'name' ? 'fullName' : item.field;
          if (!mapped[targetField]) {
            mapped[targetField] = item.message;
          }
        });
        setErrors(mapped);
      }
      toast.error(
        error?.normalizedMessage ||
          'Unable to submit your inquiry right now. Please try again.'
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <>
      <section className="py-16 md:py-20 bg-surface-secondary border-b border-outline">
        <Container>
          <SectionHeading
            eyebrow="Get In Touch"
            title="CONTACT"
            highlight="FITZONE"
            subtitle="Book a free club tour, ask about corporate memberships, or connect with our coaching team."
            as="h1"
            size="xl"
          />
        </Container>
      </section>

      <section className="py-16 md:py-24 bg-surface">
        <Container className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Contact Form */}
          <div className="lg:col-span-7 bg-surface-card border border-outline rounded-md p-8">
            <h2 className="font-headline text-headline-md uppercase text-on-surface mb-6">
              Send Us a Message
            </h2>
            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <Input
                  label="Full Name"
                  type="text"
                  required
                  placeholder="Arjun Mehta"
                  value={form.fullName}
                  onChange={handleChange('fullName')}
                  error={errors.fullName}
                  inputClassName="bg-surface-secondary"
                />
                <Input
                  label="Phone Number"
                  type="tel"
                  required
                  placeholder="+91 98450 12345"
                  value={form.phone}
                  onChange={handleChange('phone')}
                  error={errors.phone}
                  inputClassName="bg-surface-secondary"
                />
              </div>

              <Input
                label="Email Address"
                type="email"
                required
                placeholder="arjun@fitzone.in"
                value={form.email}
                onChange={handleChange('email')}
                error={errors.email}
                inputClassName="bg-surface-secondary"
              />

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="contact-message"
                  className="font-label text-label-md text-on-surface"
                >
                  Message
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  required
                  value={form.message}
                  onChange={handleChange('message')}
                  placeholder="Tell us about your fitness goals or preferred tour time..."
                  className={`w-full rounded bg-surface-secondary border px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors duration-state-change ${
                    errors.message ? 'border-error focus:border-error focus:ring-error' : 'border-outline'
                  }`}
                />
                {errors.message ? (
                  <p className="font-body text-body-sm text-error">{errors.message}</p>
                ) : null}
              </div>

              <div className="pt-1">
                <Button type="submit" variant="primary" size="lg" loading={submitting}>
                  Send Message
                </Button>
              </div>
            </form>
          </div>

          {/* Contact Info & Map */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="bg-surface-card border border-outline rounded-md p-8 flex flex-col gap-6">
              <div className="flex items-start gap-4">
                <span className="w-10 h-10 rounded bg-surface-secondary border border-outline flex items-center justify-center text-primary shrink-0">
                  <MapPin className="w-5 h-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-title text-title-md text-on-surface">
                    Club Address
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-muted mt-1">
                    {CONTACT_DETAILS.address}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <span className="w-10 h-10 rounded bg-surface-secondary border border-outline flex items-center justify-center text-primary shrink-0">
                  <Phone className="w-5 h-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-title text-title-md text-on-surface">
                    Phone
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-muted mt-1 tabular-nums">
                    {CONTACT_DETAILS.phone}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <span className="w-10 h-10 rounded bg-surface-secondary border border-outline flex items-center justify-center text-primary shrink-0">
                  <Mail className="w-5 h-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-title text-title-md text-on-surface">
                    Email
                  </h3>
                  <p className="font-body text-body-sm text-primary mt-1">
                    {CONTACT_DETAILS.email}
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-outline flex items-center justify-between gap-4">
                <span className="font-label text-label-md uppercase text-on-surface-muted">
                  Follow Us
                </span>
                <div className="flex items-center gap-3">
                  <a
                    href="https://instagram.com"
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded bg-surface-secondary border border-outline font-label text-label-md text-on-surface hover:border-primary hover:text-primary transition-colors"
                  >
                    Instagram
                  </a>
                  <a
                    href="https://youtube.com"
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded bg-surface-secondary border border-outline font-label text-label-md text-on-surface hover:border-primary hover:text-primary transition-colors"
                  >
                    YouTube
                  </a>
                </div>
              </div>
            </div>

            {/* Interactive Map Card */}
            <div className="bg-surface-card border border-outline rounded-md p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-title text-title-md text-on-surface">
                  Location Map
                </h3>
                <span className="font-label text-label-md text-primary tabular-nums">
                  {CONTACT_DETAILS.coordinates}
                </span>
              </div>

              <div className="relative h-56 rounded bg-surface-secondary border border-outline flex flex-col items-center justify-center gap-3 p-6 text-center overflow-hidden">
                <span className="w-12 h-12 rounded-full bg-primary/15 border border-primary flex items-center justify-center text-primary">
                  <Navigation className="w-6 h-6" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-title text-title-md text-on-surface">
                    FitZone Flagship Club
                  </p>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    {CONTACT_DETAILS.landmark}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-surface-card border border-outline font-label text-label-md text-on-surface-muted">
                  {CONTACT_DETAILS.parkingBadge}
                </span>
              </div>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
