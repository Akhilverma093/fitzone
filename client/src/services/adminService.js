import api from './api';

export function cleanQueryParams(params = {}) {
  const cleaned = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) continue;
      cleaned[key] = trimmed;
      continue;
    }
    cleaned[key] = value;
  }
  return cleaned;
}

export function extractApiErrorMessage(error, fallback = 'Request failed.') {
  const firstValidationError = error?.response?.data?.errors?.[0]?.message;
  return (
    firstValidationError ||
    error?.normalizedMessage ||
    error?.response?.data?.message ||
    fallback
  );
}

export const adminService = {
  async getStats() {
    const { data } = await api.get('/admin/stats');
    return data;
  },

  async listUsers({
    search = '',
    role = 'all',
    isActive = 'all',
    page = 1,
    limit = 10,
  } = {}) {
    const { data } = await api.get('/admin/users', {
      params: cleanQueryParams({ search, role, isActive, page, limit }),
    });
    return data;
  },

  async getUserDetails(userId) {
    const { data } = await api.get(`/admin/users/${encodeURIComponent(userId)}`);
    return data;
  },

  async updateUser(userId, payload) {
    const { data } = await api.patch(
      `/admin/users/${encodeURIComponent(userId)}`,
      payload
    );
    return data;
  },

  async deleteUser(userId) {
    const { data } = await api.delete(
      `/admin/users/${encodeURIComponent(userId)}`
    );
    return data;
  },

  async listMemberships({
    status = 'all',
    search = '',
    page = 1,
    limit = 10,
  } = {}) {
    const { data } = await api.get('/admin/memberships', {
      params: cleanQueryParams({ status, search, page, limit }),
    });
    return data;
  },

  async getMembershipById(membershipId) {
    const { data } = await api.get(
      `/admin/memberships/${encodeURIComponent(membershipId)}`
    );
    return data;
  },

  async grantMembership(payload) {
    const { data } = await api.post('/admin/memberships', payload);
    return data;
  },

  async updateMembership(membershipId, payload) {
    const { data } = await api.patch(
      `/admin/memberships/${encodeURIComponent(membershipId)}`,
      payload
    );
    return data;
  },

  async listPayments({
    status = 'all',
    search = '',
    from = '',
    to = '',
    page = 1,
    limit = 10,
  } = {}) {
    const { data } = await api.get('/admin/payments', {
      params: cleanQueryParams({ status, search, from, to, page, limit }),
    });
    return data;
  },

  async listPlans() {
    const { data } = await api.get('/admin/plans');
    return data;
  },

  async createPlan(payload) {
    const { data } = await api.post('/admin/plans', payload);
    return data;
  },

  async updatePlan(planId, payload) {
    const { data } = await api.patch(
      `/admin/plans/${encodeURIComponent(planId)}`,
      payload
    );
    return data;
  },

  async deletePlan(planId) {
    const { data } = await api.delete(
      `/admin/plans/${encodeURIComponent(planId)}`
    );
    return data;
  },

  async listEnquiries({
    status = 'all',
    notificationStatus = 'all',
    search = '',
    page = 1,
    limit = 10,
  } = {}) {
    const { data } = await api.get('/admin/enquiries', {
      params: cleanQueryParams({
        status,
        notificationStatus,
        search,
        page,
        limit,
      }),
    });
    return data;
  },

  async getEnquiryById(enquiryId) {
    const { data } = await api.get(
      `/admin/enquiries/${encodeURIComponent(enquiryId)}`
    );
    return data;
  },

  async updateEnquiry(enquiryId, payload) {
    const { data } = await api.patch(
      `/admin/enquiries/${encodeURIComponent(enquiryId)}`,
      payload
    );
    return data;
  },
};
