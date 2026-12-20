import api from './api';

export const authService = {
  async register(payload) {
    const { data } = await api.post('/auth/register', payload);
    return data;
  },

  async login(payload) {
    const { data } = await api.post('/auth/login', payload);
    return data;
  },

  async refresh() {
    const { data } = await api.post('/auth/refresh', {}, {
      skipAuthRefresh: true,
    });
    return data;
  },

  async logout() {
    const { data } = await api.post('/auth/logout', {}, {
      skipAuthRefresh: true,
    });
    return data;
  },

  async logoutAll() {
    const { data } = await api.post('/auth/logout-all', {});
    return data;
  },

  async getMe() {
    const { data } = await api.get('/auth/me');
    return data;
  },

  async forgotPassword(payload) {
    const { data } = await api.post('/auth/forgot-password', payload);
    return data;
  },

  async resetPassword(token, payload) {
    const { data } = await api.post(
      `/auth/reset-password/${encodeURIComponent(token)}`,
      payload
    );
    return data;
  },
};
