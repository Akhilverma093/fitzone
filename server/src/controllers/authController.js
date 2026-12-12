import { authService } from '../services/authService.js';

export const authController = {
  async register(req, res, next) {
    try {
      const result = await authService.register(req.validatedBody);
      res.status(201).json({
        success: true,
        message: 'Account created successfully.',
        ...result,
      });
    } catch (error) {
      next(error);
    }
  },

  async login(req, res, next) {
    try {
      const result = await authService.login(req.validatedBody);
      res.status(200).json({
        success: true,
        message: 'Logged in successfully.',
        ...result,
      });
    } catch (error) {
      next(error);
    }
  },

  async logout(_req, res) {
    res.status(200).json({
      success: true,
      message: 'Logged out successfully.',
    });
  },

  async me(req, res, next) {
    try {
      const user = await authService.getCurrentUser(req.user.id);
      res.status(200).json({
        success: true,
        user,
      });
    } catch (error) {
      next(error);
    }
  },

  async forgotPassword(req, res, next) {
    try {
      const result = await authService.forgotPassword(req.validatedBody);
      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  },

  async resetPassword(req, res, next) {
    try {
      const result = await authService.resetPassword({
        token: req.params.token,
        password: req.validatedBody.password,
      });
      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  },
};
