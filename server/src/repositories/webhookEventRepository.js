import { WebhookEvent } from '../models/WebhookEvent.js';

export const webhookEventRepository = {
  async findByEventId(eventId, { session = null } = {}) {
    if (!eventId) return null;
    const query = WebhookEvent.findOne({ eventId });
    if (session) query.session(session);
    return query.lean();
  },

  async recordEvent(
    {
      eventId,
      eventType,
      razorpayOrderId = '',
      razorpayPaymentId = '',
      status = 'processed',
    },
    { session = null } = {}
  ) {
    const doc = new WebhookEvent({
      eventId,
      eventType,
      razorpayOrderId,
      razorpayPaymentId,
      status,
      processedAt: new Date(),
    });
    await doc.save(session ? { session } : undefined);
    return doc.toObject();
  },

  async deleteByEventIds(eventIds = []) {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('deleteByEventIds() is restricted to test environments.');
    }
    if (!eventIds.length) return;
    await WebhookEvent.deleteMany({ eventId: { $in: eventIds } });
  },

  async deleteByOrderIds(orderIds = []) {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('deleteByOrderIds() is restricted to test environments.');
    }
    if (!orderIds.length) return;
    await WebhookEvent.deleteMany({ razorpayOrderId: { $in: orderIds } });
  },
};
