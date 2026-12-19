import api from './api';

export const membershipService = {
  async getMyCurrentMembership() {
    const { data } = await api.get('/memberships/my-current');
    return data;
  },

  async getMyMembershipHistory({ page = 1, limit = 10 } = {}) {
    const { data } = await api.get('/memberships/my-history', {
      params: { page, limit },
    });
    return data;
  },
};
