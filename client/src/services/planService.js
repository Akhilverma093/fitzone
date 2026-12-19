import api from './api';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export const planService = {
  async getPlans() {
    const { data } = await api.get('/plans');
    return data.plans || [];
  },

  async getPlanById(id) {
    if (!OBJECT_ID_REGEX.test(String(id || ''))) {
      throw new Error('Invalid plan identifier format.');
    }
    const { data } = await api.get(`/plans/${id}`);
    return data.plan;
  },
};
