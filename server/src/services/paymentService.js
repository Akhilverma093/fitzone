import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  getRazorpayClient,
  isPlaceholderSecret,
} from '../config/razorpay.js';
import { planRepository } from '../repositories/planRepository.js';
import {
  paymentRepository,
  sanitizePaymentForClient,
} from '../repositories/paymentRepository.js';
import { webhookEventRepository } from '../repositories/webhookEventRepository.js';
import { membershipRepository } from '../repositories/membershipRepository.js';
import {
  formatMembershipRecord,
  membershipService,
} from './membershipService.js';
import { AppError } from '../utils/AppError.js';

function createHttpError(message, statusCode, { code, retryAfterSeconds } = {}) {
  const err = new AppError(message, statusCode);
  if (code) err.code = code;
  if (retryAfterSeconds) err.retryAfterSeconds = retryAfterSeconds;
  return err;
}

function timingSafeHexEqual(expectedHex, providedHex) {
  if (
    typeof expectedHex !== 'string' ||
    typeof providedHex !== 'string' ||
    !expectedHex ||
    !providedHex
  ) {
    return false;
  }
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(providedHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function computeHmacSha256Hex(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function generateReceipt() {
  return `rcpt_${crypto.randomUUID().replace(/-/g, '').slice(0, 32)}`;
}

async function withTimeout(promise, timeoutMs, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(
            createHttpError(`${label} timed out.`, 504, {
              code: 'RAZORPAY_TIMEOUT',
              retryAfterSeconds: 3,
            })
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function formatOrderResponse(payment, plan, keyId, user) {
  const snapshot = payment.planSnapshot || plan;
  return {
    orderId: payment.razorpayOrderId,
    receipt: payment.receipt,
    amount: payment.amountPaise,
    amountInr: payment.amount,
    currency: payment.currency || 'INR',
    keyId,
    plan: {
      id: payment.planId,
      name: snapshot?.name || plan?.name || 'FitZone Membership',
      slug: snapshot?.slug || plan?.slug || '',
      durationMonths: snapshot?.durationMonths || plan?.durationMonths,
      durationDays: snapshot?.durationDays || plan?.durationDays,
      price: snapshot?.price ?? payment.amount,
    },
    prefill: {
      name: user?.name || '',
      email: user?.email || '',
      contact: user?.phone || '',
    },
  };
}

export function createPaymentService({
  razorpayClientFactory = getRazorpayClient,
  keyIdProvider = () => env.RAZORPAY_KEY_ID,
  keySecretProvider = () => env.RAZORPAY_KEY_SECRET,
  webhookSecretProvider = () => env.RAZORPAY_WEBHOOK_SECRET,
  requestTimeoutMs = env.RAZORPAY_REQUEST_TIMEOUT_MS,
  leaseMs = env.RESERVATION_LEASE_MS,
  heartbeatMs = env.LEASE_HEARTBEAT_INTERVAL_MS,
  nowProvider = () => new Date(),
  nodeEnvProvider = () => env.NODE_ENV,
  enableInFlightSingleFlight = true,
} = {}) {
  const inFlightOrderCreations = new Map();

  async function runWithLeaseHeartbeat({ id, lockId }, workFn) {
    let active = true;
    const intervalDelay = Math.max(10, heartbeatMs);
    const timer = setInterval(() => {
      if (!active) return;
      const nextExpiry = new Date(nowProvider().getTime() + leaseMs);
      paymentRepository
        .renewReservationLease({ id, lockId, leaseExpiresAt: nextExpiry })
        .catch(() => {
          // Non-fatal; ownership checks handle missed heartbeats safely
        });
    }, intervalDelay);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }

    try {
      return await workFn();
    } finally {
      active = false;
      clearInterval(timer);
    }
  }

  async function finalizeOrderWithRetry({ id, lockId, razorpayOrderId }) {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await paymentRepository.finalizeCreatedOrder({
          id,
          lockId,
          razorpayOrderId,
        });
      } catch (err) {
        lastError = err;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 75));
        }
      }
    }
    throw lastError;
  }

  async function reconcileReceiptOrders({ razorpayClient, payment }) {
    const listResponse = await withTimeout(
      razorpayClient.orders.all({ receipt: payment.receipt, count: 10 }),
      requestTimeoutMs,
      'Razorpay orders reconciliation'
    );
    const items = Array.isArray(listResponse?.items) ? listResponse.items : [];
    const expectedAmount =
      payment.amountPaise ?? Math.round((payment.amount || 0) * 100);
    return (
      items.find(
        (order) =>
          order.receipt === payment.receipt &&
          Number(order.amount) === expectedAmount &&
          String(order.currency || 'INR').toUpperCase() ===
            String(payment.currency || 'INR').toUpperCase()
      ) || null
    );
  }

  async function resolveExistingReservation({ user, plan, existing }) {
    const expectedAmountPaise = Math.round(plan.price * 100);

    if (existing.status === 'paid') {
      throw createHttpError(
        'This checkout attempt has already been completed.',
        409,
        { code: 'ORDER_ALREADY_PAID' }
      );
    }

    if (
      String(existing.planId) !== String(plan.id) ||
      Number(existing.amountPaise) !== expectedAmountPaise
    ) {
      throw createHttpError(
        'Idempotency key cannot be reused for a different plan or price.',
        409,
        { code: 'IDEMPOTENCY_KEY_MISMATCH' }
      );
    }

    if (existing.reservationStatus === 'created' && existing.razorpayOrderId) {
      return {
        statusCode: 200,
        reused: true,
        order: formatOrderResponse(existing, plan, keyIdProvider(), user),
      };
    }

    if (existing.reservationStatus === 'reconciliation_required') {
      throw createHttpError(
        'Order creation status requires reconciliation. Please wait or start a new checkout attempt.',
        503,
        {
          code: 'ORDER_RECONCILIATION_REQUIRED',
          retryAfterSeconds: 5,
        }
      );
    }

    const now = nowProvider();
    const leaseExpiresAt = existing.leaseExpiresAt
      ? new Date(existing.leaseExpiresAt)
      : new Date(
          new Date(existing.reservationStartedAt || existing.createdAt).getTime() +
            leaseMs
        );

    if (leaseExpiresAt > now) {
      throw createHttpError(
        'Order creation is currently in progress. Please retry shortly.',
        503,
        {
          code: 'ORDER_CREATION_IN_PROGRESS',
          retryAfterSeconds: 2,
        }
      );
    }

    return reconcileStaleReservation({ user, plan, existing, now });
  }

  async function reconcileStaleReservation({ user, plan, existing, now }) {
    const recoveryToken = crypto.randomUUID();
    const claimed = await paymentRepository.claimStaleReservationLease({
      userId: user.id,
      idempotencyKey: existing.idempotencyKey,
      now,
      newLeaseExpiresAt: new Date(now.getTime() + leaseMs),
      recoveryLockId: recoveryToken,
    });

    if (!claimed) {
      const latest = await paymentRepository.findByUserIdAndIdempotencyKey(
        user.id,
        existing.idempotencyKey
      );
      if (latest?.reservationStatus === 'created' && latest.razorpayOrderId) {
        return {
          statusCode: 200,
          reused: true,
          order: formatOrderResponse(latest, plan, keyIdProvider(), user),
        };
      }
      if (latest?.reservationStatus === 'reconciliation_required') {
        throw createHttpError(
          'Order creation status requires reconciliation.',
          503,
          { code: 'ORDER_RECONCILIATION_REQUIRED', retryAfterSeconds: 5 }
        );
      }
      throw createHttpError(
        'Order recovery is currently in progress. Please retry shortly.',
        503,
        { code: 'ORDER_CREATION_IN_PROGRESS', retryAfterSeconds: 2 }
      );
    }

    const razorpayClient = razorpayClientFactory();
    let matchedOrder = null;
    try {
      matchedOrder = await runWithLeaseHeartbeat(
        { id: claimed.id, lockId: recoveryToken },
        () => reconcileReceiptOrders({ razorpayClient, payment: claimed })
      );
    } catch {
      matchedOrder = null;
    }

    if (matchedOrder) {
      let finalized = await paymentRepository.finalizeCreatedOrder({
        id: claimed.id,
        lockId: recoveryToken,
        razorpayOrderId: matchedOrder.id,
      });

      if (!finalized) {
        finalized = await paymentRepository.promoteOrderOwnershipSafe({
          id: claimed.id,
          razorpayOrderId: matchedOrder.id,
        });
      }

      if (finalized?.razorpayOrderId) {
        return {
          statusCode: 200,
          reused: true,
          order: formatOrderResponse(finalized, plan, keyIdProvider(), user),
        };
      }
    }

    await paymentRepository.markReconciliationRequired({
      id: claimed.id,
      lockId: recoveryToken,
    });

    throw createHttpError(
      'Unable to automatically confirm Razorpay order creation status. Marked for reconciliation.',
      503,
      {
        code: 'ORDER_RECONCILIATION_REQUIRED',
        retryAfterSeconds: 5,
      }
    );
  }

  async function executeCreateOrder({ user, planId, idempotencyKey }) {
    const plan = await planRepository.findActiveById(planId);
    if (!plan) {
      throw new AppError('Selected membership plan was not found.', 404);
    }

    const amountPaise = Math.round(plan.price * 100);
    if (!Number.isInteger(amountPaise) || amountPaise < 100) {
      throw new AppError('Plan price is invalid for online payment.', 400);
    }

    const existing = await paymentRepository.findByUserIdAndIdempotencyKey(
      user.id,
      idempotencyKey
    );
    if (existing) {
      return resolveExistingReservation({ user, plan, existing });
    }

    const razorpayClient = razorpayClientFactory();
    const now = nowProvider();
    const lockToken = crypto.randomUUID();
    const receipt = generateReceipt();
    const planSnapshot = {
      name: plan.name,
      slug: plan.slug,
      durationMonths: plan.durationMonths,
      durationDays: plan.durationDays,
      price: plan.price,
    };

    let reservation;
    try {
      reservation = await paymentRepository.createReservation({
        userId: user.id,
        planId: plan.id,
        receipt,
        idempotencyKey,
        amount: plan.price,
        amountPaise,
        currency: plan.currency || 'INR',
        planSnapshot,
        reservationStartedAt: now,
        leaseExpiresAt: new Date(now.getTime() + leaseMs),
        reservationLockId: lockToken,
      });
    } catch (err) {
      if (err?.code === 11000) {
        const concurrentExisting =
          await paymentRepository.findByUserIdAndIdempotencyKey(
            user.id,
            idempotencyKey
          );
        if (concurrentExisting) {
          return resolveExistingReservation({
            user,
            plan,
            existing: concurrentExisting,
          });
        }
      }
      throw err;
    }

    let rzpOrder;
    try {
      rzpOrder = await runWithLeaseHeartbeat(
        { id: reservation.id, lockId: lockToken },
        () =>
          withTimeout(
            razorpayClient.orders.create({
              amount: amountPaise,
              currency: plan.currency || 'INR',
              receipt,
              notes: {
                userId: String(user.id),
                planId: String(plan.id),
                planSlug: plan.slug,
                idempotencyKey,
              },
            }),
            requestTimeoutMs,
            'Razorpay order creation'
          )
      );
    } catch (createErr) {
      // Never delete reservation or create another Razorpay order on uncertain outcome
      let reconciledOrder = null;
      try {
        reconciledOrder = await reconcileReceiptOrders({
          razorpayClient,
          payment: reservation,
        });
      } catch {
        reconciledOrder = null;
      }

      if (reconciledOrder) {
        const promoted = await paymentRepository.promoteOrderOwnershipSafe({
          id: reservation.id,
          razorpayOrderId: reconciledOrder.id,
        });
        if (promoted?.razorpayOrderId) {
          return {
            statusCode: 200,
            reused: true,
            order: formatOrderResponse(promoted, plan, keyIdProvider(), user),
          };
        }
      }

      await paymentRepository.markReconciliationRequired({
        id: reservation.id,
        lockId: lockToken,
      });

      if (createErr?.code === 'RAZORPAY_TIMEOUT') {
        throw createHttpError(
          'Razorpay order creation timed out and requires reconciliation.',
          503,
          { code: 'ORDER_RECONCILIATION_REQUIRED', retryAfterSeconds: 3 }
        );
      }

      throw createHttpError(
        'Could not confirm Razorpay order creation. Reservation marked for reconciliation.',
        503,
        { code: 'ORDER_RECONCILIATION_REQUIRED', retryAfterSeconds: 3 }
      );
    }

    let finalized;
    try {
      finalized = await finalizeOrderWithRetry({
        id: reservation.id,
        lockId: lockToken,
        razorpayOrderId: rzpOrder.id,
      });
    } catch (persistErr) {
      console.error('[FitZone Payment Reconciliation Alert]', {
        message: 'Failed to persist Razorpay order ID after creation.',
        receipt: reservation.receipt,
        razorpayOrderId: rzpOrder.id,
        userId: user.id,
        idempotencyKey,
        error: persistErr.message,
      });
      throw createHttpError(
        'Order was created with payment gateway but could not be saved immediately. Please retry shortly.',
        503,
        { code: 'ORDER_PERSISTENCE_RETRY', retryAfterSeconds: 2 }
      );
    }

    // If lease expired/changed ownership while orders.create() succeeded, safely promote
    if (!finalized) {
      const current = await paymentRepository.findById(reservation.id);
      if (
        current?.reservationStatus === 'created' &&
        current.razorpayOrderId === rzpOrder.id
      ) {
        return {
          statusCode: 200,
          reused: true,
          order: formatOrderResponse(current, plan, keyIdProvider(), user),
        };
      }

      if (
        current &&
        ['creating', 'reconciliation_required'].includes(
          current.reservationStatus
        )
      ) {
        finalized = await paymentRepository.promoteOrderOwnershipSafe({
          id: reservation.id,
          razorpayOrderId: rzpOrder.id,
        });
      }

      if (!finalized?.razorpayOrderId) {
        throw createHttpError(
          'Order state changed unexpectedly during creation.',
          409,
          { code: 'ORDER_STATE_CONFLICT' }
        );
      }
    }

    return {
      statusCode: 201,
      reused: false,
      order: formatOrderResponse(finalized, plan, keyIdProvider(), user),
    };
  }

  async function resolveDurationDays(payment) {
    if (payment.planSnapshot?.durationDays) {
      return payment.planSnapshot.durationDays;
    }
    const plan = await planRepository.findByIdIncludingInactive(payment.planId);
    if (!plan) {
      throw new AppError('Referenced membership plan no longer exists.', 404);
    }
    return plan.durationDays;
  }

  async function settleVerifiedPayment({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature = undefined,
    verifiedVia,
    paymentMethod = '',
    webhookEvent = null,
  }) {
    const session = await mongoose.startSession();
    try {
      let settlementResult = null;

      await session.withTransaction(async () => {
        const now = nowProvider();

        if (webhookEvent) {
          try {
            await webhookEventRepository.recordEvent(webhookEvent, { session });
          } catch (err) {
            if (err?.code === 11000) {
              settlementResult = {
                duplicate: true,
                alreadyProcessed: true,
                activated: false,
              };
              return;
            }
            throw err;
          }
        }

        const transitioned = await paymentRepository.transitionToPaidAtomic(
          {
            razorpayOrderId,
            razorpayPaymentId,
            razorpaySignature,
            verifiedVia,
            paymentMethod,
            paidAt: now,
          },
          { session }
        );

        if (!transitioned) {
          const existing = await paymentRepository.findByOrderId(
            razorpayOrderId,
            { session }
          );
          if (!existing) {
            throw new AppError('Payment order record not found.', 404);
          }

          if (existing.status === 'paid') {
            if (
              existing.razorpayPaymentId &&
              existing.razorpayPaymentId !== razorpayPaymentId
            ) {
              throw new AppError(
                'Order is already settled under a different Razorpay payment ID.',
                409
              );
            }

            if (existing.membershipId) {
              const existingMembership = await membershipRepository.findById(
                existing.membershipId,
                { session }
              );
              settlementResult = {
                alreadyProcessed: true,
                activated: true,
                payment: sanitizePaymentForClient(existing),
                membership: existingMembership
                  ? formatMembershipRecord(existingMembership, now)
                  : null,
              };
              return;
            }

            const durationDays = await resolveDurationDays(existing);
            const activation =
              await membershipService.activateOrExtendMembership({
                userId: existing.userId,
                plan: { id: existing.planId, durationDays },
                paymentId: existing.id,
                now,
                session,
              });
            const linked = await paymentRepository.attachMembershipId(
              { paymentId: existing.id, membershipId: activation.membership.id },
              { session }
            );
            settlementResult = {
              alreadyProcessed: true,
              activated: true,
              payment: sanitizePaymentForClient(linked),
              membership: activation.membership,
            };
            return;
          }

          throw new AppError(
            `Payment cannot be settled from status "${existing.status}".`,
            409
          );
        }

        const durationDays = await resolveDurationDays(transitioned);
        const activation = await membershipService.activateOrExtendMembership({
          userId: transitioned.userId,
          plan: { id: transitioned.planId, durationDays },
          paymentId: transitioned.id,
          now,
          session,
        });

        const linkedPayment = await paymentRepository.attachMembershipId(
          {
            paymentId: transitioned.id,
            membershipId: activation.membership.id,
          },
          { session }
        );

        settlementResult = {
          alreadyProcessed: false,
          activated: true,
          payment: sanitizePaymentForClient(linkedPayment),
          membership: activation.membership,
        };
      });

      return settlementResult;
    } finally {
      await session.endSession();
    }
  }

  return {
    async createOrder({ user, planId, idempotencyKey }) {
      const flightKey = `${user.id}:${idempotencyKey}`;
      if (enableInFlightSingleFlight && inFlightOrderCreations.has(flightKey)) {
        return inFlightOrderCreations.get(flightKey);
      }

      const promise = executeCreateOrder({ user, planId, idempotencyKey });
      if (enableInFlightSingleFlight) {
        inFlightOrderCreations.set(flightKey, promise);
      }

      try {
        return await promise;
      } finally {
        if (enableInFlightSingleFlight) {
          inFlightOrderCreations.delete(flightKey);
        }
      }
    },

    async verifyCheckoutPayment({
      userId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    }) {
      const payment = await paymentRepository.findByOrderIdAndUserId(
        razorpay_order_id,
        userId
      );
      if (!payment || payment.reservationStatus !== 'created') {
        throw new AppError('Payment order not found.', 404);
      }

      if (razorpay_order_id !== payment.razorpayOrderId) {
        throw new AppError('Razorpay order mismatch.', 400);
      }

      const keySecret = keySecretProvider();
      const isTestEnv = nodeEnvProvider() === 'test';
      if (!keySecret || (!isTestEnv && isPlaceholderSecret(keySecret))) {
        throw new AppError('Razorpay key secret is not configured.', 503);
      }

      // Compute HMAC strictly using server-stored razorpayOrderId
      const expectedSignature = computeHmacSha256Hex(
        keySecret,
        `${payment.razorpayOrderId}|${razorpay_payment_id}`
      );
      if (!timingSafeHexEqual(expectedSignature, razorpay_signature)) {
        throw new AppError('Payment signature verification failed.', 400);
      }

      if (payment.status === 'paid' && payment.membershipId) {
        if (
          payment.razorpayPaymentId &&
          payment.razorpayPaymentId !== razorpay_payment_id
        ) {
          throw new AppError(
            'Order is already settled under a different Razorpay payment ID.',
            409
          );
        }
        const existingMembership = await membershipRepository.findById(
          payment.membershipId
        );
        return {
          statusCode: 200,
          alreadyProcessed: true,
          activated: true,
          message: 'Payment already verified and membership active.',
          payment: sanitizePaymentForClient(payment),
          membership: existingMembership
            ? formatMembershipRecord(existingMembership, nowProvider())
            : null,
        };
      }

      // Fetch authoritative payment & order status from Razorpay outside transaction
      const razorpayClient = razorpayClientFactory();
      const [rzpPayment, rzpOrder] = await Promise.all([
        withTimeout(
          razorpayClient.payments.fetch(razorpay_payment_id),
          requestTimeoutMs,
          'Razorpay payment status fetch'
        ),
        withTimeout(
          razorpayClient.orders.fetch(payment.razorpayOrderId),
          requestTimeoutMs,
          'Razorpay order status fetch'
        ),
      ]);

      const expectedAmountPaise =
        payment.amountPaise ?? Math.round((payment.amount || 0) * 100);
      const expectedCurrency = String(payment.currency || 'INR').toUpperCase();

      if (
        !rzpPayment ||
        rzpPayment.order_id !== payment.razorpayOrderId ||
        Number(rzpPayment.amount) !== expectedAmountPaise ||
        String(rzpPayment.currency || '').toUpperCase() !== expectedCurrency
      ) {
        throw new AppError(
          'Razorpay payment details do not match this order.',
          400
        );
      }

      if (
        !rzpOrder ||
        rzpOrder.id !== payment.razorpayOrderId ||
        Number(rzpOrder.amount) !== expectedAmountPaise ||
        String(rzpOrder.currency || '').toUpperCase() !== expectedCurrency
      ) {
        throw new AppError(
          'Razorpay order details do not match stored order terms.',
          400
        );
      }

      if (rzpPayment.status === 'failed') {
        await paymentRepository.transitionPendingToFailed({
          razorpayOrderId: payment.razorpayOrderId,
          razorpayPaymentId: razorpay_payment_id,
          failureReason:
            rzpPayment.error_description ||
            rzpPayment.error_reason ||
            'Payment failed at gateway.',
        });
        throw new AppError('Payment failed at Razorpay. Please try again.', 400);
      }

      if (rzpPayment.status !== 'captured' || rzpOrder.status !== 'paid') {
        return {
          statusCode: 202,
          alreadyProcessed: false,
          activated: false,
          message:
            'Payment is authorized and awaiting capture. Your membership will activate once capture completes.',
          payment: sanitizePaymentForClient(payment),
          membership: null,
        };
      }

      const settled = await settleVerifiedPayment({
        razorpayOrderId: payment.razorpayOrderId,
        razorpayPaymentId: razorpay_payment_id,
        razorpaySignature: razorpay_signature,
        verifiedVia: 'checkout',
        paymentMethod: rzpPayment.method || '',
      });

      return {
        statusCode: 200,
        ...settled,
        message: settled.alreadyProcessed
          ? 'Payment already verified and membership active.'
          : 'Payment verified and membership activated.',
      };
    },

    async reportClientFailure({ userId, razorpay_order_id, reason = '', code = '' }) {
      const payment = await paymentRepository.findByOrderIdAndUserId(
        razorpay_order_id,
        userId
      );
      if (!payment) {
        throw new AppError('Payment order not found.', 404);
      }

      const note = [code, reason].filter(Boolean).join(': ');
      // Informational telemetry only — never modifies authoritative Payment.status
      const updated = await paymentRepository.recordClientFailureNote({
        razorpayOrderId: razorpay_order_id,
        userId,
        note: note || 'Client reported checkout failure.',
      });

      return {
        acknowledged: true,
        payment: sanitizePaymentForClient(updated || payment),
      };
    },

    async handleWebhook({ rawBody, signature, eventId }) {
      const webhookSecret = webhookSecretProvider();
      const isTestEnv = nodeEnvProvider() === 'test';
      if (!webhookSecret || (!isTestEnv && isPlaceholderSecret(webhookSecret))) {
        throw new AppError('Razorpay webhook secret is not configured.', 503);
      }

      if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
        throw new AppError('Raw webhook payload buffer is required.', 400);
      }

      if (!signature || typeof signature !== 'string') {
        throw new AppError('Missing Razorpay webhook signature.', 400);
      }

      const expectedSignature = computeHmacSha256Hex(webhookSecret, rawBody);
      if (!timingSafeHexEqual(expectedSignature, signature.trim())) {
        throw new AppError('Invalid Razorpay webhook signature.', 400);
      }

      const trimmedEventId = String(eventId || '').trim();
      if (!trimmedEventId) {
        throw new AppError('Missing x-razorpay-event-id header.', 400);
      }

      const alreadyRecorded = await webhookEventRepository.findByEventId(
        trimmedEventId
      );
      if (alreadyRecorded) {
        return { duplicate: true, handled: true };
      }

      let payload;
      try {
        payload = JSON.parse(rawBody.toString('utf8'));
      } catch {
        throw new AppError('Malformed webhook JSON payload.', 400);
      }

      const eventType = String(payload?.event || '').trim();
      if (!eventType) {
        throw new AppError('Missing webhook event type.', 400);
      }

      async function resolveOrRecoverPaymentForWebhook({
        orderId,
        orderEntity = null,
      }) {
        const direct = await paymentRepository.findByOrderId(orderId);
        if (direct) {
          return { payment: direct, fetchedOrderEntity: orderEntity };
        }

        // Recover reservation if backend crashed after orders.create() before saving razorpayOrderId
        let rzpOrder = orderEntity;
        if (!rzpOrder?.receipt) {
          const razorpayClient = razorpayClientFactory();
          try {
            rzpOrder = await withTimeout(
              razorpayClient.orders.fetch(orderId),
              requestTimeoutMs,
              'Razorpay order lookup for webhook recovery'
            );
          } catch {
            return { payment: null, fetchedOrderEntity: orderEntity };
          }
        }

        if (!rzpOrder?.receipt) {
          return { payment: null, fetchedOrderEntity: rzpOrder };
        }

        const byReceipt = await paymentRepository.findByReceipt(rzpOrder.receipt);
        if (
          !byReceipt ||
          !['creating', 'reconciliation_required'].includes(
            byReceipt.reservationStatus
          )
        ) {
          return { payment: null, fetchedOrderEntity: rzpOrder };
        }

        if (byReceipt.razorpayOrderId && byReceipt.razorpayOrderId !== orderId) {
          return { payment: null, fetchedOrderEntity: rzpOrder };
        }

        const expectedAmountPaise =
          byReceipt.amountPaise ?? Math.round((byReceipt.amount || 0) * 100);
        const expectedCurrency = String(
          byReceipt.currency || 'INR'
        ).toUpperCase();

        if (
          Number(rzpOrder.amount) !== expectedAmountPaise ||
          String(rzpOrder.currency || '').toUpperCase() !== expectedCurrency
        ) {
          throw new AppError(
            'Recovered Razorpay order details do not match reservation terms.',
            400
          );
        }

        const promoted = await paymentRepository.promoteOrderOwnershipSafe({
          id: byReceipt.id,
          razorpayOrderId: orderId,
        });

        return { payment: promoted || byReceipt, fetchedOrderEntity: rzpOrder };
      }

      if (eventType === 'payment.captured') {
        const paymentEntity = payload?.payload?.payment?.entity;
        const orderId = paymentEntity?.order_id;
        const paymentId = paymentEntity?.id;

        if (!orderId || !paymentId) {
          throw new AppError('Invalid payment.captured webhook payload.', 400);
        }

        const { payment, fetchedOrderEntity } =
          await resolveOrRecoverPaymentForWebhook({
            orderId,
            orderEntity: payload?.payload?.order?.entity || null,
          });
        if (!payment) {
          await webhookEventRepository
            .recordEvent({
              eventId: trimmedEventId,
              eventType,
              razorpayOrderId: orderId,
              razorpayPaymentId: paymentId,
              status: 'ignored',
            })
            .catch(() => {});
          return { handled: true, ignored: true };
        }

        const expectedAmountPaise =
          payment.amountPaise ?? Math.round((payment.amount || 0) * 100);
        const expectedCurrency = String(payment.currency || 'INR').toUpperCase();

        if (
          paymentEntity.status !== 'captured' ||
          paymentEntity.order_id !== payment.razorpayOrderId ||
          Number(paymentEntity.amount) !== expectedAmountPaise ||
          String(paymentEntity.currency || '').toUpperCase() !== expectedCurrency
        ) {
          throw new AppError(
            'Webhook payment.captured payload failed amount, currency, or status checks.',
            400
          );
        }

        // Confirm order is paid either from payload.order or server-side fetch outside transaction
        let orderEntity = fetchedOrderEntity;
        if (!orderEntity || orderEntity.status !== 'paid') {
          const razorpayClient = razorpayClientFactory();
          orderEntity = await withTimeout(
            razorpayClient.orders.fetch(payment.razorpayOrderId),
            requestTimeoutMs,
            'Razorpay order verification fetch'
          );
        }

        if (
          !orderEntity ||
          orderEntity.id !== payment.razorpayOrderId ||
          orderEntity.status !== 'paid' ||
          Number(orderEntity.amount) !== expectedAmountPaise ||
          String(orderEntity.currency || '').toUpperCase() !== expectedCurrency
        ) {
          throw new AppError(
            'Associated Razorpay order is not paid or failed verification.',
            400
          );
        }

        const settled = await settleVerifiedPayment({
          razorpayOrderId: payment.razorpayOrderId,
          razorpayPaymentId: paymentId,
          verifiedVia: 'webhook',
          paymentMethod: paymentEntity.method || '',
          webhookEvent: {
            eventId: trimmedEventId,
            eventType,
            razorpayOrderId: payment.razorpayOrderId,
            razorpayPaymentId: paymentId,
            status: 'processed',
          },
        });

        return { handled: true, ...settled };
      }

      if (eventType === 'order.paid') {
        const orderEntity = payload?.payload?.order?.entity;
        const orderId = orderEntity?.id;
        if (!orderId) {
          throw new AppError('Invalid order.paid webhook payload.', 400);
        }

        const { payment } = await resolveOrRecoverPaymentForWebhook({
          orderId,
          orderEntity,
        });
        if (!payment) {
          await webhookEventRepository
            .recordEvent({
              eventId: trimmedEventId,
              eventType,
              razorpayOrderId: orderId,
              status: 'ignored',
            })
            .catch(() => {});
          return { handled: true, ignored: true };
        }

        const expectedAmountPaise =
          payment.amountPaise ?? Math.round((payment.amount || 0) * 100);
        const expectedCurrency = String(payment.currency || 'INR').toUpperCase();

        if (
          orderEntity.status !== 'paid' ||
          orderEntity.id !== payment.razorpayOrderId ||
          Number(orderEntity.amount) !== expectedAmountPaise ||
          String(orderEntity.currency || '').toUpperCase() !== expectedCurrency
        ) {
          throw new AppError(
            'Webhook order.paid payload failed amount, currency, or status checks.',
            400
          );
        }

        // Retrieve payments for this order via server-side Razorpay API outside transaction
        const razorpayClient = razorpayClientFactory();
        const orderPayments = await withTimeout(
          razorpayClient.orders.fetchPayments(payment.razorpayOrderId),
          requestTimeoutMs,
          'Razorpay order payments fetch'
        );
        const items = Array.isArray(orderPayments?.items)
          ? orderPayments.items
          : [];
        const capturedPayment = items.find(
          (item) =>
            item.status === 'captured' &&
            item.order_id === payment.razorpayOrderId &&
            Number(item.amount) === expectedAmountPaise &&
            String(item.currency || '').toUpperCase() === expectedCurrency
        );

        if (!capturedPayment) {
          throw new AppError(
            'No valid captured payment found for order.paid webhook.',
            400
          );
        }

        const settled = await settleVerifiedPayment({
          razorpayOrderId: payment.razorpayOrderId,
          razorpayPaymentId: capturedPayment.id,
          verifiedVia: 'webhook',
          paymentMethod: capturedPayment.method || '',
          webhookEvent: {
            eventId: trimmedEventId,
            eventType,
            razorpayOrderId: payment.razorpayOrderId,
            razorpayPaymentId: capturedPayment.id,
            status: 'processed',
          },
        });

        return { handled: true, ...settled };
      }

      if (eventType === 'payment.failed') {
        const paymentEntity = payload?.payload?.payment?.entity;
        const orderId = paymentEntity?.order_id;
        const paymentId = paymentEntity?.id || '';
        const reason =
          paymentEntity?.error_description ||
          paymentEntity?.error_reason ||
          'Payment failed.';

        if (orderId) {
          await resolveOrRecoverPaymentForWebhook({ orderId }).catch(() => {});
        }

        const session = await mongoose.startSession();
        let duplicate = false;
        try {
          await session.withTransaction(async () => {
            try {
              await webhookEventRepository.recordEvent(
                {
                  eventId: trimmedEventId,
                  eventType,
                  razorpayOrderId: orderId || '',
                  razorpayPaymentId: paymentId,
                  status: 'processed',
                },
                { session }
              );
            } catch (err) {
              if (err?.code === 11000) {
                duplicate = true;
                return;
              }
              throw err;
            }

            if (orderId) {
              await paymentRepository.transitionPendingToFailed(
                {
                  razorpayOrderId: orderId,
                  failureReason: reason,
                  razorpayPaymentId: paymentId || undefined,
                },
                { session }
              );
            }
          });
        } finally {
          await session.endSession();
        }

        return duplicate ? { duplicate: true, handled: true } : { handled: true };
      }

      try {
        await webhookEventRepository.recordEvent({
          eventId: trimmedEventId,
          eventType,
          status: 'ignored',
        });
      } catch (err) {
        if (err?.code === 11000) {
          return { duplicate: true, handled: true };
        }
        throw err;
      }

      return { handled: true, ignored: true };
    },

    async getUserPaymentHistory(userId, { page = 1, limit = 10 } = {}) {
      const { docs, total } = await paymentRepository.findHistoryByUserId(
        userId,
        { page, limit }
      );
      return {
        payments: docs.map(sanitizePaymentForClient),
        pagination: {
          page,
          limit,
          total,
          totalPages: total > 0 ? Math.ceil(total / limit) : 1,
        },
      };
    },
  };
}

export const paymentService = createPaymentService();
