import api from './api';

export const userService = {
  async getProfile() {
    const { data } = await api.get('/users/profile');
    return data;
  },

  async updateProfile(payload) {
    const { data } = await api.put('/users/profile', payload);
    return data;
  },

  async changePassword(payload) {
    const { data } = await api.put('/users/change-password', payload);
    return data;
  },
};
