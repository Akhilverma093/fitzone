import api from './api';

export const contactService = {
  async submitInquiry(payload) {
    const { data } = await api.post('/contact', payload);
    return data;
  },
};
