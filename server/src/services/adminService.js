import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { withUserMembershipLock } from '../utils/userMembershipLock.js';
import { sanitizeUser, userRepository } from '../repositories/userRepository.js';
import { refreshSessionRepository } from '../repositories/refreshSessionRepository.js';
import { membershipRepository } from '../repositories/membershipRepository.js';
import {
  paymentRepository,
  sanitizePaymentForClient,
} from '../repositories/paymentRepository.js';
import { planRepository } from '../repositories/planRepository.js';
import {
  contactRepository,
  sanitizeInquiryForAdmin,
} from '../repositories/contactRepository.js';
import {
  MS_PER_DAY,
  deriveMembershipStatus,
  formatMembershipRecord,
  membershipService,
} from './membershipService.js';
import {
  isValidPlanDurationPair,
  parseBoundaryDate,
} from '../utils/adminValidationHelpers.js';

function buildPagination(page, limit, total) {
  return {
    page,
    limit,
    total,
    totalPages: total > 0 ? Math.ceil(total / limit) : 1,
  };
}

export function createAdminService({
  userRepo = userRepository,
  membershipRepo = membershipRepository,
  paymentRepo = paymentRepository,
  planRepo = planRepository,
  contactRepo = contactRepository,
  refreshSessionRepo = refreshSessionRepository,
  membershipSvc = membershipService,
  membershipLeaseMs = env.MEMBERSHIP_LOCK_LEASE_MS,
  membershipLeaseWaitMs = env.MEMBERSHIP_LOCK_WAIT_MS,
  planDeleteLeaseMs = env.PLAN_DELETE_LOCK_LEASE_MS,
  nowProvider = () => new Date(),
} = {}) {
  return {
    async getDashboardStats() {
      const now = nowProvider();
      await membershipSvc.syncExpiredMemberships(null, now);

      const [userStats, membershipStats, paymentStats, recentRegistrations] =
        await Promise.all([
          userRepo.countAdminStats(),
          membershipRepo.countAdminStats(now),
          paymentRepo.getAdminStatsSummary({ recentLimit: 5 }),
          userRepo.findRecentUsers(5),
        ]);

      return {
        stats: {
          totalUsers: userStats.totalUsers,
          activeUsers: userStats.activeUsers,
          totalActiveMemberships: membershipStats.active,
          activeMemberships: membershipStats.active,
          expiredMemberships: membershipStats.expired,
          scheduledMemberships: membershipStats.scheduled,
          cancelledMemberships: membershipStats.cancelled,
          totalSuccessfulPayments: paymentStats.totalSuccessfulPayments,
          totalRevenue: paymentStats.totalRevenue,
        },
        recentTransactions: paymentStats.recentTransactions,
        recentRegistrations,
      };
    },

    async listUsers({ search = '', role = 'all', isActive = 'all', page = 1, limit = 10 }) {
      const { docs, total } = await userRepo.findAdminPaginated({
        search,
        role,
        isActive,
        page,
        limit,
      });

      return {
        users: docs,
        pagination: buildPagination(page, limit, total),
      };
    },

    async getUserDetails(userId) {
      const now = nowProvider();
      const user = await userRepo.findById(userId);
      if (!user) {
        throw new AppError('User account not found.', 404);
      }

      const [membershipSummary, membershipHistory, paymentHistory] =
        await Promise.all([
          membershipSvc.getCurrentMembership(userId, now),
          membershipSvc.getMembershipHistory(userId, { page: 1, limit: 25, now }),
          paymentRepo.findHistoryByUserId(userId, { page: 1, limit: 25 }),
        ]);

      return {
        user: sanitizeUser(user),
        membershipSummary,
        memberships: membershipHistory.memberships,
        payments: paymentHistory.docs.map(sanitizePaymentForClient),
      };
    },

    async updateUser(userId, updates, actingAdmin) {
      if (actingAdmin?.id === userId && updates.isActive === false) {
        throw new AppError(
          'You cannot suspend or deactivate your own admin account.',
          403
        );
      }

      const target = await userRepo.findById(userId);
      if (!target) {
        throw new AppError('User account not found.', 404);
      }

      const isDeactivatingActiveAdmin =
        target.role === 'admin' && target.isActive && updates.isActive === false;
      if (isDeactivatingActiveAdmin) {
        const activeAdmins = await userRepo.countActiveAdmins();
        if (activeAdmins <= 1) {
          throw new AppError(
            'Cannot deactivate the last active admin account.',
            409
          );
        }
      }

      const allowedUpdates = {};
      if (updates.name !== undefined) allowedUpdates.name = updates.name;
      if (updates.phone !== undefined) allowedUpdates.phone = updates.phone;
      if (updates.isActive !== undefined) {
        allowedUpdates.isActive = updates.isActive;
      }

      const updated = await userRepo.updateById(userId, allowedUpdates, {
        ...(updates.isActive === false ? { incrementTokenVersion: true } : {}),
      });
      if (!updated) {
        throw new AppError('User account not found.', 404);
      }

      if (isDeactivatingActiveAdmin) {
        const remainingAdmins = await userRepo.countActiveAdmins();
        if (remainingAdmins < 1) {
          await userRepo.updateById(userId, { isActive: true });
          throw new AppError(
            'Cannot deactivate the last active admin account.',
            409
          );
        }
      }

      if (
        updates.isActive === false &&
        refreshSessionRepo?.revokeAllSessionsForUser
      ) {
        await refreshSessionRepo.revokeAllSessionsForUser({
          userId,
          now: nowProvider(),
          reason: 'admin_deactivated',
        });
      }

      return sanitizeUser(updated);
    },

    async deleteUser(userId, actingAdmin) {
      if (actingAdmin?.id === userId) {
        throw new AppError('You cannot delete your own admin account.', 403);
      }

      const target = await userRepo.findById(userId);
      if (!target) {
        throw new AppError('User account not found.', 404);
      }

      const isActiveAdmin = target.role === 'admin' && target.isActive;
      if (isActiveAdmin) {
        const activeAdmins = await userRepo.countActiveAdmins();
        if (activeAdmins <= 1) {
          throw new AppError(
            'Cannot delete the last active admin account.',
            409
          );
        }
      }

      const [hasMemberships, hasPayments, hasAuditActorRefs, hasEnquiryRefs] =
        await Promise.all([
          membershipRepo.existsByUserId(userId),
          paymentRepo.existsByUserId(userId),
          membershipRepo.existsActorReferenceByUserId(userId),
          contactRepo.existsResolvedByUserId(userId),
        ]);

      // Atomically freeze the account and bump tokenVersion first so no new
      // tokens, sessions, payments, or memberships can be created concurrently.
      const deactivated = await userRepo.updateById(
        userId,
        {
          isActive: false,
          resetPasswordToken: null,
          resetPasswordExpires: null,
        },
        { incrementTokenVersion: true }
      );
      if (!deactivated) {
        throw new AppError('User account not found.', 404);
      }

      if (isActiveAdmin) {
        const remainingAdmins = await userRepo.countActiveAdmins();
        if (remainingAdmins < 1) {
          await userRepo.updateById(userId, { isActive: true });
          throw new AppError(
            'Cannot delete the last active admin account.',
            409
          );
        }
      }

      let mustPreserveRecord =
        hasMemberships || hasPayments || hasAuditActorRefs || hasEnquiryRefs;

      if (!mustPreserveRecord) {
        const [
          lateMemberships,
          latePayments,
          lateAuditActorRefs,
          lateEnquiryRefs,
        ] = await Promise.all([
          membershipRepo.existsByUserId(userId),
          paymentRepo.existsByUserId(userId),
          membershipRepo.existsActorReferenceByUserId(userId),
          contactRepo.existsResolvedByUserId(userId),
        ]);
        mustPreserveRecord =
          lateMemberships ||
          latePayments ||
          lateAuditActorRefs ||
          lateEnquiryRefs;
      }

      if (refreshSessionRepo?.revokeAllSessionsForUser) {
        await refreshSessionRepo.revokeAllSessionsForUser({
          userId,
          now: nowProvider(),
          reason: 'admin_deactivated',
        });
      }

      if (mustPreserveRecord) {
        return {
          action: 'deactivated',
          message:
            'User has existing membership, payment, or audit history and was deactivated instead of permanently deleted.',
          user: sanitizeUser(deactivated),
        };
      }

      await userRepo.deleteById(userId);
      return {
        action: 'deleted',
        message: 'User account permanently deleted.',
        deletedUserId: userId,
      };
    },

    async listMemberships({ status = 'all', search = '', page = 1, limit = 10 }) {
      const now = nowProvider();
      await membershipSvc.syncExpiredMemberships(null, now);

      const { docs, total } = await membershipRepo.findAdminPaginated({
        status,
        search,
        page,
        limit,
        now,
      });

      return {
        memberships: docs.map((record) => formatMembershipRecord(record, now)),
        pagination: buildPagination(page, limit, total),
      };
    },

    async getMembershipById(membershipId) {
      const now = nowProvider();
      const record = await membershipRepo.findByIdPopulated(membershipId);
      if (!record) {
        throw new AppError('Membership record not found.', 404);
      }

      if (record.status === 'active' && new Date(record.endDate) <= now) {
        await membershipSvc.syncExpiredMemberships(record.userId, now);
        const refreshed = await membershipRepo.findByIdPopulated(membershipId);
        return formatMembershipRecord(refreshed, now);
      }

      return formatMembershipRecord(record, now);
    },

    async grantMembership({ userId, planId, startDate = null, notes = '' }, actingAdmin) {
      const targetUser = await userRepo.findById(userId);
      if (!targetUser) {
        throw new AppError('User account not found.', 404);
      }
      if (!targetUser.isActive) {
        throw new AppError(
          'Cannot grant membership to a suspended user account.',
          400
        );
      }

      const initialPlan = await planRepo.findByIdIncludingInactive(planId);
      if (!initialPlan) {
        throw new AppError('Membership plan not found.', 404);
      }
      if (!initialPlan.isActive) {
        throw new AppError(
          'Cannot grant a disabled membership plan. Enable the plan first.',
          400
        );
      }

      const grantedResult = await withUserMembershipLock(
        userId,
        async () => {
          const now = nowProvider();
          const freshUser = await userRepo.findById(userId);
          if (!freshUser) {
            throw new AppError('User account not found.', 404);
          }
          if (!freshUser.isActive) {
            throw new AppError(
              'Cannot grant membership to a suspended user account.',
              400
            );
          }

          const freshPlan =
            typeof planRepo.findActiveById === 'function'
              ? await planRepo.findActiveById(planId, { now })
              : await planRepo.findByIdIncludingInactive(planId);
          if (!freshPlan || !freshPlan.isActive) {
            const existingPlan = await planRepo.findByIdIncludingInactive(planId);
            if (!existingPlan) {
              throw new AppError('Membership plan not found.', 404);
            }
            throw new AppError(
              'Cannot grant a disabled membership plan. Enable the plan first.',
              400
            );
          }

          const created = await membershipSvc.activateOrExtendMembership({
            userId,
            plan: freshPlan,
            paymentId: null,
            now,
            notes: notes || 'Manual admin membership grant',
            source: 'admin_grant',
            grantedBy: actingAdmin.id,
            auditActor: { id: actingAdmin.id, email: actingAdmin.email },
            requestedStartDate: startDate || null,
          });

          // Post-create plan check closes race with concurrent freeze-then-delete
          const planStillAvailable =
            typeof planRepo.findActiveById === 'function'
              ? await planRepo.findActiveById(planId, { now: nowProvider() })
              : await planRepo.findByIdIncludingInactive(planId);
          if (!planStillAvailable || !planStillAvailable.isActive) {
            if (typeof membershipRepo.deleteById === 'function') {
              await membershipRepo
                .deleteById(created.membership.id)
                .catch(() => {});
            }
            throw new AppError(
              'Cannot grant a membership plan that is currently disabled or being deleted.',
              409
            );
          }

          return created;
        },
        {
          userRepo,
          leaseMs: membershipLeaseMs,
          maxWaitMs: membershipLeaseWaitMs,
          conflictStatusCode: 409,
          nowProvider,
        }
      );

      return {
        membership: grantedResult.membership,
        isRenewal: grantedResult.isRenewal,
      };
    },

    async updateMembership(membershipId, payload, actingAdmin) {
      const initial = await membershipRepo.findByIdPopulated(membershipId);
      if (!initial) {
        throw new AppError('Membership record not found.', 404);
      }

      const initialNow = nowProvider();
      const initialDerivedStatus = deriveMembershipStatus(initial, initialNow);
      const initialIsRazorpay =
        initial.source === 'razorpay' || Boolean(initial.paymentId);
      if (initialIsRazorpay) {
        if (
          payload.extendDays !== undefined ||
          payload.endDate !== undefined
        ) {
          throw new AppError(
            'Razorpay-verified memberships cannot be extended directly. Issue a separate manual admin grant instead.',
            409
          );
        }
        if (
          payload.status === 'active' &&
          (initialDerivedStatus === 'cancelled' ||
            initialDerivedStatus === 'expired')
        ) {
          throw new AppError(
            'Cancelled or expired Razorpay-verified memberships cannot be reactivated directly. Issue a separate manual admin grant instead.',
            409
          );
        }
      }

      return withUserMembershipLock(
        initial.userId,
        async () => {
          const now = nowProvider();
          const existing = await membershipRepo.findByIdPopulated(membershipId);
          if (!existing) {
            throw new AppError('Membership record not found.', 404);
          }

          const currentDerivedStatus = deriveMembershipStatus(existing, now);
          const isRazorpayMembership =
            existing.source === 'razorpay' || Boolean(existing.paymentId);

          if (isRazorpayMembership) {
            if (
              payload.extendDays !== undefined ||
              payload.endDate !== undefined
            ) {
              throw new AppError(
                'Razorpay-verified memberships cannot be extended directly. Issue a separate manual admin grant instead.',
                409
              );
            }
            if (
              payload.status === 'active' &&
              (currentDerivedStatus === 'cancelled' ||
                currentDerivedStatus === 'expired')
            ) {
              throw new AppError(
                'Cancelled or expired Razorpay-verified memberships cannot be reactivated directly. Issue a separate manual admin grant instead.',
                409
              );
            }
          }

          const startDate = new Date(existing.startDate);
          const currentEndDate = new Date(existing.endDate);
          let nextEndDate = currentEndDate;

          if (payload.extendDays !== undefined) {
            const extensionBase = currentEndDate > now ? currentEndDate : now;
            nextEndDate = new Date(
              extensionBase.getTime() + payload.extendDays * MS_PER_DAY
            );
          } else if (payload.endDate !== undefined) {
            nextEndDate = new Date(payload.endDate);
          }

          if (Number.isNaN(nextEndDate.getTime()) || nextEndDate <= startDate) {
            throw new AppError(
              'Membership expiry date must be strictly after its start date.',
              400
            );
          }

          let nextStatus = existing.status;
          if (payload.status === 'cancelled') {
            nextStatus = 'cancelled';
          } else if (payload.status === 'active') {
            if (nextEndDate <= now) {
              throw new AppError(
                'Cannot reactivate an expired membership without extending its expiry date into the future.',
                400
              );
            }
            nextStatus = 'active';
          } else if (
            (payload.extendDays !== undefined || payload.endDate !== undefined) &&
            nextEndDate > now &&
            existing.status === 'expired'
          ) {
            nextStatus = 'active';
          } else if (existing.status === 'active' && nextEndDate <= now) {
            nextStatus = 'expired';
          }

          if (
            nextStatus === 'active' &&
            nextEndDate > now &&
            (payload.extendDays !== undefined ||
              payload.endDate !== undefined ||
              payload.status === 'active')
          ) {
            const userMemberships = await membershipRepo.findAllByUserId(
              existing.userId
            );
            const overlapping = userMemberships.find(
              (other) =>
                other.id !== existing.id &&
                other.status !== 'cancelled' &&
                startDate < new Date(other.endDate) &&
                new Date(other.startDate) < nextEndDate
            );
            if (overlapping) {
              throw new AppError(
                'Membership update would overlap an existing active or queued membership period. Extend the latest queued membership or issue a new renewal grant instead.',
                409
              );
            }
          }

          let action = 'updated';
          if (nextStatus === 'cancelled' && existing.status !== 'cancelled') {
            action = 'cancelled';
          } else if (
            nextStatus === 'active' &&
            (existing.status === 'cancelled' || currentDerivedStatus === 'expired')
          ) {
            action = 'reactivated';
          } else if (nextEndDate.getTime() > currentEndDate.getTime()) {
            action = 'extended';
          }

          const updates = {
            endDate: nextEndDate,
            status: nextStatus,
            ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
            ...(payload.extendDays !== undefined || payload.endDate !== undefined
              ? { autoDerivedExpiry: false }
              : {}),
          };

          const auditEntry = {
            action,
            actorId: actingAdmin.id,
            actorEmail: actingAdmin.email || '',
            note:
              payload.notes !== undefined
                ? payload.notes
                : payload.extendDays
                  ? `Extended by ${payload.extendDays} days`
                  : `Membership ${action} by admin`,
            previousEndDate: currentEndDate,
            newEndDate: nextEndDate,
            previousStatus: existing.status,
            newStatus: nextStatus,
            at: now,
          };

          const saved = await membershipRepo.updateByIdWithAudit(
            membershipId,
            updates,
            auditEntry,
            {
              expectedState: {
                status: existing.status,
                endDate: existing.endDate,
                updatedAt: existing.updatedAt,
              },
            }
          );

          if (!saved) {
            throw new AppError(
              'Membership record was modified concurrently. Please refresh and try again.',
              409
            );
          }

          if (
            nextStatus === 'active' &&
            nextEndDate > now &&
            (payload.extendDays !== undefined ||
              payload.endDate !== undefined ||
              payload.status === 'active')
          ) {
            const membershipsAfter = await membershipRepo.findAllByUserId(
              existing.userId
            );
            const postOverlap = membershipsAfter.find(
              (other) =>
                other.id !== existing.id &&
                other.status !== 'cancelled' &&
                startDate < new Date(other.endDate) &&
                new Date(other.startDate) < nextEndDate
            );
            if (postOverlap) {
              await membershipRepo
                .updateByIdWithAudit(
                  membershipId,
                  {
                    endDate: currentEndDate,
                    status: existing.status,
                    autoDerivedExpiry: existing.autoDerivedExpiry,
                  },
                  null
                )
                .catch(() => {});
              throw new AppError(
                'Membership update would overlap an existing active or queued membership period. Extend the latest queued membership or issue a new renewal grant instead.',
                409
              );
            }
          }

          return formatMembershipRecord(saved, now);
        },
        {
          userRepo,
          leaseMs: membershipLeaseMs,
          maxWaitMs: membershipLeaseWaitMs,
          conflictStatusCode: 409,
          nowProvider,
        }
      );
    },

    async listPayments({
      status = 'all',
      search = '',
      from = undefined,
      to = undefined,
      page = 1,
      limit = 10,
    }) {
      const fromDate = parseBoundaryDate(from, false);
      const toDate = parseBoundaryDate(to, true);

      const { docs, total, summary } = await paymentRepo.findAdminPaginated({
        status,
        search,
        fromDate,
        toDate,
        page,
        limit,
      });

      return {
        payments: docs,
        summary,
        pagination: buildPagination(page, limit, total),
      };
    },

    async listPlans() {
      const [plans, membershipCounts, paymentCounts] = await Promise.all([
        planRepo.findAllIncludingInactive(),
        membershipRepo.countByPlanIds(),
        paymentRepo.countByPlanIds(),
      ]);

      return plans.map((plan) => ({
        ...plan,
        membershipCount: membershipCounts.get(plan.id) || 0,
        paymentCount: paymentCounts.get(plan.id) || 0,
      }));
    },

    async createPlan(payload) {
      const conflict = await planRepo.findConflict({
        name: payload.name,
        slug: payload.slug,
      });
      if (conflict) {
        throw new AppError(
          'A membership plan with this name or slug already exists.',
          409
        );
      }

      return planRepo.createPlan({
        name: payload.name.trim(),
        slug: payload.slug.trim().toLowerCase(),
        description: payload.description.trim(),
        price: payload.price,
        currency: payload.currency || 'INR',
        durationMonths: payload.durationMonths,
        durationDays: payload.durationDays,
        features: payload.features || [],
        isPopular: Boolean(payload.isPopular),
        isActive: payload.isActive !== undefined ? Boolean(payload.isActive) : true,
      });
    },

    async updatePlan(planId, updates) {
      const existing = await planRepo.findByIdIncludingInactive(planId);
      if (!existing) {
        throw new AppError('Membership plan not found.', 404);
      }

      const nextMonths = updates.durationMonths ?? existing.durationMonths;
      const nextDays = updates.durationDays ?? existing.durationDays;
      if (!isValidPlanDurationPair(nextMonths, nextDays)) {
        throw new AppError(
          'durationDays must match durationMonths (1m: 28-31d, 6m: 180-186d, 12m: 365-366d).',
          400
        );
      }

      if (updates.name !== undefined) {
        const conflict = await planRepo.findConflict({
          name: updates.name,
          excludeId: planId,
        });
        if (conflict) {
          throw new AppError(
            'Another membership plan already uses this name.',
            409
          );
        }
      }

      const updated = await planRepo.updatePlanById(planId, updates, {
        now: nowProvider(),
      });
      if (!updated) {
        const stillExists = await planRepo.findByIdIncludingInactive(planId);
        if (stillExists) {
          throw new AppError(
            'Membership plan deletion is currently in progress. Please retry shortly.',
            409
          );
        }
        throw new AppError('Membership plan not found.', 404);
      }
      return updated;
    },

    async deletePlan(planId) {
      const lockId = crypto.randomUUID();
      const now = nowProvider();
      const leaseExpiresAt = new Date(now.getTime() + planDeleteLeaseMs);

      const claimed = await planRepo.claimPlanForDeletion(planId, {
        lockId,
        now,
        leaseExpiresAt,
      });

      if (!claimed) {
        const existing = await planRepo.findByIdIncludingInactive(planId);
        if (!existing) {
          throw new AppError('Membership plan not found.', 404);
        }
        throw new AppError(
          'Membership plan deletion is already in progress. Please retry shortly.',
          409
        );
      }

      let restored = false;
      try {
        const [hasMemberships, hasPayments] = await Promise.all([
          membershipRepo.existsByPlanId(planId),
          paymentRepo.existsByPlanId(planId),
        ]);

        if (hasMemberships || hasPayments) {
          await planRepo.restorePlanAfterDeletionAbort(planId, {
            lockId,
            previousIsActive: claimed.previousIsActive,
          });
          restored = true;
          throw new AppError(
            'Cannot delete a plan referenced by existing memberships or payments. Disable it instead.',
            409
          );
        }

        const deleted = await planRepo.deleteFrozenPlanById(planId, { lockId });
        if (!deleted) {
          throw new AppError(
            'Membership plan state changed concurrently during deletion. Please retry.',
            409
          );
        }

        restored = true;
        return {
          deletedPlanId: planId,
          message: 'Membership plan deleted successfully.',
        };
      } finally {
        if (!restored) {
          await planRepo
            .restorePlanAfterDeletionAbort(planId, {
              lockId,
              previousIsActive: claimed.previousIsActive,
            })
            .catch(() => {});
        }
      }
    },

      async listEnquiries({
        status = 'all',
        notificationStatus = 'all',
        search = '',
        page = 1,
        limit = 10,
      } = {}) {
        const { docs, total, summary } = await contactRepo.findAdminPaginated({
          status,
          notificationStatus,
          search,
          page,
          limit,
        });

        return {
          enquiries: docs,
          summary,
          pagination: buildPagination(page, limit, total),
        };
      },

      async getEnquiryById(enquiryId) {
        const record = await contactRepo.findByIdPopulated(enquiryId);
        if (!record) {
          throw new AppError('Contact inquiry not found.', 404);
        }
        return sanitizeInquiryForAdmin(record);
      },

      async updateEnquiry(enquiryId, updates, actorAdmin) {
        const existing = await contactRepo.findByIdPopulated(enquiryId);
        if (!existing) {
          throw new AppError('Contact inquiry not found.', 404);
        }

        const fieldsToSet = {};
        if (updates.adminNote !== undefined) {
          fieldsToSet.adminNote = updates.adminNote;
        }

        if (updates.status !== undefined) {
          fieldsToSet.status = updates.status;
          if (updates.status === 'resolved') {
            fieldsToSet.resolvedBy = actorAdmin?.id || null;
            fieldsToSet.resolvedByEmail = actorAdmin?.email || '';
            fieldsToSet.resolvedAt = nowProvider();
          } else if (
            updates.status === 'new' ||
            updates.status === 'in_progress'
          ) {
            fieldsToSet.resolvedBy = null;
            fieldsToSet.resolvedByEmail = '';
            fieldsToSet.resolvedAt = null;
          }
        }

        const updated = await contactRepo.updateAdminById(enquiryId, fieldsToSet);
        if (!updated) {
          throw new AppError('Contact inquiry not found.', 404);
        }
        return sanitizeInquiryForAdmin(updated);
      },
    };
  }

export const adminService = createAdminService();
