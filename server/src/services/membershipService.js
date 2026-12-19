import { AppError } from '../utils/AppError.js';
import { membershipRepository } from '../repositories/membershipRepository.js';
import { isDateOnlyIsoString } from '../utils/adminValidationHelpers.js';

export const MS_PER_DAY = 86400000;
export const EXPIRING_SOON_DAYS = 7;

export function deriveMembershipStatus(record, now = new Date()) {
  if (!record) return 'none';
  if (record.status === 'cancelled') return 'cancelled';

  const start = new Date(record.startDate);
  const end = new Date(record.endDate);

  if (record.status === 'expired' || end <= now) {
    return 'expired';
  }
  if (start > now) {
    return 'scheduled';
  }
  return 'active';
}

export function calculateRecordRemainingDays(record, now = new Date()) {
  if (!record) return 0;
  const effectiveStatus = deriveMembershipStatus(record, now);
  if (effectiveStatus !== 'active') return 0;

  const end = new Date(record.endDate);
  return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / MS_PER_DAY));
}

export function calculateStartsInDays(record, now = new Date()) {
  if (!record) return 0;
  const effectiveStatus = deriveMembershipStatus(record, now);
  if (effectiveStatus !== 'scheduled') return 0;

  const start = new Date(record.startDate);
  return Math.max(1, Math.ceil((start.getTime() - now.getTime()) / MS_PER_DAY));
}

export function formatMembershipRecord(record, now = new Date()) {
  if (!record) return null;
  const effectiveStatus = deriveMembershipStatus(record, now);
  return {
    ...record,
    effectiveStatus,
    remainingDays: calculateRecordRemainingDays(record, now),
    startsInDays: calculateStartsInDays(record, now),
  };
}

export const membershipService = {
  async syncExpiredMemberships(userId = null, now = new Date(), options = {}) {
    if (userId) {
      return membershipRepository.syncExpiredByUserId(userId, now, options);
    }
    return membershipRepository.syncAllExpired(now, options);
  },

  async getCurrentMembership(userId, now = new Date()) {
    await membershipRepository.syncExpiredByUserId(userId, now);

    const allRecords = await membershipRepository.findAllByUserId(userId);
    if (allRecords.length === 0) {
      return {
        status: 'none',
        membership: null,
        coverage: {
          startDate: null,
          endDate: null,
          currentPeriodEndDate: null,
          remainingDays: 0,
          currentPeriodRemainingDays: 0,
          startsInDays: 0,
          isExpiringSoon: false,
          queuedRenewalsCount: 0,
        },
        queuedRenewals: [],
      };
    }

    const activeOrFuture = allRecords.filter(
      (record) => record.status === 'active' && new Date(record.endDate) > now
    );

    const activeRecord = activeOrFuture.find(
      (record) =>
        new Date(record.startDate) <= now && new Date(record.endDate) > now
    );

    if (activeRecord) {
      const coverageStart = new Date(activeRecord.startDate);
      let coverageEnd = new Date(activeRecord.endDate);
      const queuedRenewals = [];

      for (const candidate of activeOrFuture) {
        if (candidate.id === activeRecord.id) continue;
        const candidateStart = new Date(candidate.startDate);
        const candidateEnd = new Date(candidate.endDate);

        if (candidateEnd <= coverageEnd) continue;

        // Only chain contiguous/overlapping records with zero calendar gap
        if (candidateStart <= coverageEnd) {
          coverageEnd = candidateEnd;
          queuedRenewals.push(formatMembershipRecord(candidate, now));
        } else {
          break;
        }
      }

      const remainingDays = Math.max(
        0,
        Math.ceil((coverageEnd.getTime() - now.getTime()) / MS_PER_DAY)
      );
      const currentPeriodRemainingDays = Math.max(
        0,
        Math.ceil(
          (new Date(activeRecord.endDate).getTime() - now.getTime()) / MS_PER_DAY
        )
      );

      return {
        status: 'active',
        membership: formatMembershipRecord(activeRecord, now),
        coverage: {
          startDate: coverageStart,
          endDate: coverageEnd,
          currentPeriodEndDate: activeRecord.endDate,
          remainingDays,
          currentPeriodRemainingDays,
          startsInDays: 0,
          isExpiringSoon: remainingDays <= EXPIRING_SOON_DAYS,
          queuedRenewalsCount: queuedRenewals.length,
        },
        queuedRenewals,
      };
    }

    if (activeOrFuture.length > 0) {
      const scheduledRecord = activeOrFuture[0];
      const coverageStart = new Date(scheduledRecord.startDate);
      let coverageEnd = new Date(scheduledRecord.endDate);
      const queuedRenewals = [];

      for (const candidate of activeOrFuture) {
        if (candidate.id === scheduledRecord.id) continue;
        const candidateStart = new Date(candidate.startDate);
        const candidateEnd = new Date(candidate.endDate);

        if (candidateEnd <= coverageEnd) continue;
        if (candidateStart <= coverageEnd) {
          coverageEnd = candidateEnd;
          queuedRenewals.push(formatMembershipRecord(candidate, now));
        } else {
          break;
        }
      }

      const startsInDays = Math.max(
        1,
        Math.ceil((coverageStart.getTime() - now.getTime()) / MS_PER_DAY)
      );

      return {
        status: 'scheduled',
        membership: formatMembershipRecord(scheduledRecord, now),
        coverage: {
          startDate: coverageStart,
          endDate: coverageEnd,
          currentPeriodEndDate: scheduledRecord.endDate,
          remainingDays: 0,
          currentPeriodRemainingDays: 0,
          startsInDays,
          isExpiringSoon: false,
          queuedRenewalsCount: queuedRenewals.length,
        },
        queuedRenewals,
      };
    }

    const latestPastRecord = [...allRecords].sort((a, b) => {
      const endDiff = new Date(b.endDate).getTime() - new Date(a.endDate).getTime();
      if (endDiff !== 0) return endDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    })[0];

    const pastStatus = deriveMembershipStatus(latestPastRecord, now);
    return {
      status: pastStatus,
      membership: formatMembershipRecord(latestPastRecord, now),
      coverage: {
        startDate: latestPastRecord.startDate,
        endDate: latestPastRecord.endDate,
        currentPeriodEndDate: latestPastRecord.endDate,
        remainingDays: 0,
        currentPeriodRemainingDays: 0,
        startsInDays: 0,
        isExpiringSoon: false,
        queuedRenewalsCount: 0,
      },
      queuedRenewals: [],
    };
  },

  async getMembershipHistory(userId, { page = 1, limit = 10, now = new Date() } = {}) {
    await membershipRepository.syncExpiredByUserId(userId, now);

    const { docs, total } = await membershipRepository.findHistoryByUserId(
      userId,
      { page, limit }
    );

    return {
      memberships: docs.map((record) => formatMembershipRecord(record, now)),
      pagination: {
        page,
        limit,
        total,
        totalPages: total > 0 ? Math.ceil(total / limit) : 1,
      },
    };
  },

  /**
   * Internal service primitive reserved for Phase 7 verified Razorpay payment
   * handlers and Phase 8 admin manual grants. Never expose to unverified user routes.
   */
  async activateOrExtendMembership({
    userId,
    plan,
    paymentId = null,
    now = new Date(),
    session = null,
    notes = '',
    source = undefined,
    grantedBy = null,
    auditTrail = [],
    auditActor = null,
    requestedStartDate = null,
  }) {
    if (!userId || !plan || !plan.durationDays) {
      throw new AppError('Valid user and plan are required for membership activation.', 400);
    }

    await membershipRepository.syncExpiredByUserId(userId, now, { session });

    const latestNonCancelledActive =
      await membershipRepository.findLatestNonCancelledActiveByUserId(
        userId,
        now,
        { session }
      );

    let startDate;
    if (requestedStartDate) {
      const requested = new Date(requestedStartDate);
      if (Number.isNaN(requested.getTime())) {
        throw new AppError('Invalid membership start date.', 400);
      }

      const startOfTodayUtc = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
      );
      if (isDateOnlyIsoString(requestedStartDate)) {
        if (requested < startOfTodayUtc) {
          throw new AppError(
            'Manual membership startDate cannot be backdated before today.',
            400
          );
        }
        startDate = requested < now ? new Date(now) : requested;
      } else {
        if (requested.getTime() < now.getTime() - 60_000) {
          throw new AppError(
            'Manual membership startDate cannot be backdated into the past.',
            400
          );
        }
        startDate = requested;
      }

      if (
        latestNonCancelledActive &&
        startDate < new Date(latestNonCancelledActive.endDate)
      ) {
        throw new AppError(
          `User already has active/scheduled coverage through ${new Date(
            latestNonCancelledActive.endDate
          ).toISOString()}. Omit startDate to queue automatically or choose a later date.`,
          409
        );
      }
    } else {
      startDate = latestNonCancelledActive
        ? new Date(latestNonCancelledActive.endDate)
        : new Date(now);
    }

    const endDate = new Date(startDate.getTime() + plan.durationDays * MS_PER_DAY);

    if (requestedStartDate) {
      const existingRecords = await membershipRepository.findAllByUserId(userId, {
        session,
      });
      const overlapping = existingRecords.find(
        (record) =>
          record.status !== 'cancelled' &&
          startDate < new Date(record.endDate) &&
          new Date(record.startDate) < endDate
      );
      if (overlapping) {
        throw new AppError(
          'Requested membership window overlaps an existing non-cancelled membership.',
          409
        );
      }
    }
    const effectiveSource = source || (paymentId ? 'razorpay' : 'admin_grant');
    const resolvedAuditTrail =
      auditTrail.length > 0
        ? auditTrail
        : auditActor
          ? [
              {
                action: 'granted',
                actorId: auditActor.id,
                actorEmail: auditActor.email || '',
                note: notes || 'Manual admin membership grant',
                previousEndDate: latestNonCancelledActive
                  ? new Date(latestNonCancelledActive.endDate)
                  : null,
                newEndDate: endDate,
                previousStatus: null,
                newStatus: 'active',
                at: now,
              },
            ]
          : [];

    const created = await membershipRepository.create(
      {
        userId,
        planId: plan.id || plan._id,
        paymentId,
        startDate,
        endDate,
        status: 'active',
        autoDerivedExpiry: true,
        source: effectiveSource,
        grantedBy,
        notes,
        auditTrail: resolvedAuditTrail,
      },
      { session }
    );

    return {
      membership: formatMembershipRecord(created, now),
      isRenewal: Boolean(latestNonCancelledActive),
    };
  },
};
