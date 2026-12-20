import { authService } from '../services/authService.js';
import { AppError } from '../utils/AppError.js';
import {
  clearAuthCookies,
  extractRefreshTokenFromRequest,
  setAuthCookies,
} from '../utils/authCookies.js';

function getRequestMeta(req) {
  return {
    userAgent:
      typeof req.get === 'function' ? req.get('user-agent') || null : null,
    ipAddress: req.ip || null,
  };
}

function sendAuthSessionResponse(res, statusCode, message, result) {
  const { refreshToken, cookieMaxAgeMs, ...publicPayload } = result;
  setAuthCookies(res, {
    refreshToken,
    csrfToken: publicPayload.csrfToken,
    maxAgeMs: cookieMaxAgeMs,
  });

  res.status(statusCode).json({
    success: true,
    message,
    ...publicPayload,
  });
}

export const authController = {
  async register(req, res, next) {
    try {
      const result = await authService.register({
        ...req.validatedBody,
        meta: getRequestMeta(req),
      });
      sendAuthSessionResponse(
        res,
        201,
        'Account created successfully.',
        result
      );
    } catch (error) {
      next(error);
    }
  },

  async login(req, res, next) {
    try {
      const result = await authService.login({
        ...req.validatedBody,
        meta: getRequestMeta(req),
      });
      sendAuthSessionResponse(res, 200, 'Logged in successfully.', result);
    } catch (error) {
      next(error);
    }
  },

  async refresh(req, res, next) {
    try {
      const rawRefreshToken = extractRefreshTokenFromRequest(req);
      const result = await authService.refreshSession({
        rawRefreshToken,
        expectedSessionId: req.csrfSessionId || null,
      });
      sendAuthSessionResponse(
        res,
        200,
        'Session refreshed successfully.',
        result
      );
    } catch (error) {
      if (!error?.preserveCookies) {
        clearAuthCookies(res);
      }
      next(error);
    }
  },

  async logout(req, res, next) {
    try {
      await authService.logout({
        userId: req.user?.id || null,
        sessionId: req.authSessionId || null,
        rawRefreshToken:
          extractRefreshTokenFromRequest(req) ||
          req.logoutRefreshToken ||
          null,
        expectedSessionId: req.csrfSessionId || null,
      });
      clearAuthCookies(res);
      res.status(200).json({
        success: true,
        message: 'Logged out successfully.',
      });
    } catch (error) {
      next(error);
    }
  },

  async logoutAll(req, res, next) {
    try {
      if (
        req.csrfSessionId &&
        req.authSessionId &&
        req.csrfSessionId !== req.authSessionId
      ) {
        return next(
          new AppError(
            'CSRF protection: Token does not match active session.',
            403
          )
        );
      }
      await authService.logoutAll(req.user.id);
      clearAuthCookies(res);
      res.status(200).json({
        success: true,
        message: 'Logged out from all devices successfully.',
      });
    } catch (error) {
      next(error);
    }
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
