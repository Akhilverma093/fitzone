import {
  contactRepository,
  sanitizeInquiryForPublic,
} from '../repositories/contactRepository.js';
import { sendContactNotificationEmail } from './emailService.js';

export function createContactService({
  contactRepo = contactRepository,
  sendNotificationEmail = sendContactNotificationEmail,
} = {}) {
  return {
    async submitInquiry({ name, email, phone, message }) {
      // Persist inquiry first so transient SMTP failures never lose customer messages
      const persisted = await contactRepo.create({
        name,
        email,
        phone,
        message,
      });

      let notificationStatus = 'failed';
      let notificationError = '';
      let notifiedAt = null;
      let skipStateUpdate = false;

      try {
        const result = await sendNotificationEmail({ inquiry: persisted });
        if (result?.mode === 'duplicate-skipped') {
          skipStateUpdate = true;
        } else if (result?.delivered) {
          notificationStatus = 'sent';
          notifiedAt = new Date();
        } else if (result?.mode === 'console-fallback') {
          notificationStatus = 'dev_fallback';
        } else {
          notificationStatus = 'failed';
          notificationError = result?.error || 'Email notification could not be delivered.';
        }
      } catch (err) {
        notificationStatus = 'failed';
        notificationError = err?.message || 'SMTP transport error.';
      }

      if (!skipStateUpdate) {
        try {
          await contactRepo.updateNotificationState(persisted.id, {
            notificationStatus,
            notifiedAt,
            notificationError: String(notificationError).slice(0, 300),
          });
        } catch {
          // Keep public inquiry creation successful even if tracking metadata update fails
        }
      }

      return {
        message: 'Inquiry received! Our FitZone team will contact you shortly.',
        inquiry: sanitizeInquiryForPublic(persisted),
      };
    },
  };
}

export const contactService = createContactService();
