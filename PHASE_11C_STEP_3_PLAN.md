# Phase 11C – Step 3: Implementation Plan
## Refresh Token Rotation & `HttpOnly` Cookie Authentication

**Pre-Implementation Prerequisite:** Do **not** modify source code until this plan and `AUTHENTICATION_ARCHITECTURE.md` are reviewed and approved.

---

## Stage Overview & Dependencies

| Stage | Goal | Key Scope | Depends On |
|---|---|---|---|
| **3.1** | Env Config, Cookie Utilities & DB Session Schema | `env.js`, `authCookies.js`, `RefreshSession.js`, `RefreshTokenRecord.js` | Approved plan |
| **3.2** | Backend Session Rotation, Reuse Detection & Dual-Token Issuance | `refreshSessionRepository.js`, `authService.js`, `authController.js`, `authRoutes.js`, `authMiddleware.js`, `userService.js`, `adminService.js` | Stage 3.1 |
| **3.3** | CSRF Defense, CORS Credentials Alignment & Logout-All Hardening | `csrfMiddleware.js`, `app.js`, `rateLimitMiddleware.js`, backend unit/integration tests | Stage 3.2 |
| **3.4** | Frontend Memory Token Store, `withCredentials` & Single-Flight Axios Refresh | `api.js`, `authService.js`, `AuthContext.jsx`, optional multi-tab lock | Stages 3.2–3.3 |
| **3.5** | Frontend Pages, Security UI (`Logout All Devices`) & E2E Flow Verification | `UserProfilePage.jsx`, `vite.config.js` (dev proxy optional), frontend tests | Stage 3.4 |
| **3.6** | Full Automated Tests, Live Browser QA & Production Readiness Sign-Off | All 14 required test scenarios + build + security review | Stages 3.1–3.5 |

---

## Stage 3.1 — Configuration, Cookie Helpers & MongoDB Session Models

- **Files Involved:**
  - `server/src/config/env.js` (add `JWT_ACCESS_EXPIRES_IN`, `REFRESH_TOKEN_TTL_DAYS`, `REFRESH_REMEMBER_TTL_DAYS`, `ADMIN_REFRESH_TTL_HOURS`, `COOKIE_SAME_SITE`, `COOKIE_DOMAIN`, `MAX_ACTIVE_SESSIONS_PER_USER`)
  - `server/.env.example` (document safe non-secret defaults/examples)
  - *New:* `server/src/utils/authCookies.js`
  - *New:* `server/src/models/RefreshSession.js`
  - *New:* `server/src/models/RefreshTokenRecord.js`
- **Backend / Database Changes:**
  - Implement cookie flag resolution (`httpOnly: true`, `secure: env.NODE_ENV === 'production'`, `sameSite`, `path: '/api/auth'`, optional `domain`) and identical options for `clearAuthCookies(res)`.
  - Define `RefreshSession` (`sessionId` unique, `userId`, `tokenFamily` indexed, `tokenVersionSnapshot`, `userAgent`, `ipAddress`, `createdAt`, `lastUsedAt`, `expiresAt`, `revokedAt`, `revokedReason`, `reuseDetectedAt`, `purgeAt` TTL index).
  - Define `RefreshTokenRecord` (`tokenHash` unique, `sessionId`, `tokenFamily`, `userId`, `usedAt`, `revokedAt`, `expiresAt`, `purgeAt` TTL index set to `expiresAt + 7 days`).
- **Security Considerations:**
  - `tokenHash` uses SHA-256 (`crypto.createHash('sha256')`) with `select: false`; plaintext CSPRNG secrets (`32` bytes) never hit MongoDB or logs.
  - Validate `COOKIE_SAME_SITE === 'none'` only when `secure` is enabled in production.
- **Required Tests:**
  - Model schema/index validation tests, cookie attribute helper unit tests across `development`, `production`, and `test`.
- **Acceptance Criteria:**
  - New models validate cleanly, TTL indexes use `purgeAt`, and existing `server/tests/*.test.js` remain green.

---

## Stage 3.2 — Backend Refresh Rotation, Reuse Detection & Session Revocation

- **Files Involved:**
  - *New:* `server/src/repositories/refreshSessionRepository.js`
  - `server/src/services/authService.js`
  - `server/src/controllers/authController.js`
  - `server/src/routes/authRoutes.js`
  - `server/src/middlewares/authMiddleware.js`
  - `server/src/services/userService.js`
  - `server/src/services/adminService.js`
- **Backend Changes:**
  - Add `issueSessionTokens()` creating `RefreshSession` + first `RefreshTokenRecord` inside MongoDB transaction on `register()` and `login()`, enforcing admin TTL ceiling (`<= 12h`–`24h`) and per-user active session limit (`MAX_ACTIVE_SESSIONS_PER_USER`).
  - Update `signJwt()` to mint short-lived (`15m`) access tokens containing `{ sub, role, tv, sid, type: 'access' }`.
  - Implement `authService.refreshSession({ rawRefreshToken, userAgent, ipAddress })`:
    - Inside `mongoose` transaction (`session.withTransaction`):
      - Atomically consume `RefreshTokenRecord` (`findOneAndUpdate({ tokenHash, usedAt: null, revokedAt: null, expiresAt: { $gt: now } }, { $set: { usedAt: now } })`).
      - If null: look up `tokenHash`. If already used (`usedAt != null`), atomically revoke entire `tokenFamily` (`revokedReason: 'reuse_detected'`, `reuseDetectedAt: now`) and throw `401`.
      - Load parent `RefreshSession` and fresh `User`: verify `!session.revokedAt`, `user.isActive`, and `session.tokenVersionSnapshot === currentUserTokenVersion`.
      - Create child `RefreshTokenRecord` (new random `32`-byte token, same `sessionId` & `tokenFamily`), update `lastUsedAt`, return new access JWT + new raw refresh token.
  - Implement `POST /api/auth/logout` (single-device: revokes current `sid` / `tokenFamily` using cookie or `req.user` without affecting other devices) and `POST /api/auth/logout-all` (`protect` + increments `User.tokenVersion` + bulk-revokes all user sessions).
  - Update `authMiddleware.protect`: reject non-`access` type tokens (`decoded.type && decoded.type !== 'access'`), check `isActive` (`403`), `decoded.tv === currentTokenVersion` (`401`), and verify `decoded.sid` session is not revoked (`401`) so current-device logout immediately invalidates its short-lived access token!
  - Update `userService.changePassword()`, `authService.resetPassword()`, and `adminService.updateUser()` / `deleteUser()` (`isActive: false`) to bulk-revoke active `RefreshSession` records inside transactions alongside `incrementTokenVersion`.
- **Security Considerations:**
  - Transactional token consumption + child creation prevents lost sessions on transient DB failure and guarantees zero concurrent double-refresh.
  - Refresh fails closed if `User.isActive === false` or `tokenVersion` changed.
- **Required Tests:**
  - Login/signup cookie issuance & flags (`HttpOnly`, `Path=/api/auth`, `SameSite`, `Secure` in prod); refresh rotation; old refresh rejection; reuse detection revoking entire family; multi-device isolation (`logout` leaves device 2 active; `logout-all` revokes both); `changePassword`/`resetPassword`/admin deactivation revoking all refresh sessions; concurrent `/refresh` race (only 1 succeeds, or proper family check).
- **Acceptance Criteria:**
  - All backend unit & integration tests pass with zero changes to Razorpay payment logic or admin role rules.

---

## Stage 3.3 — CSRF Protection, CORS Hardening & Auth Rate Limits

- **Files Involved:**
  - *New:* `server/src/middlewares/csrfMiddleware.js`
  - `server/src/app.js`
  - `server/src/middlewares/rateLimitMiddleware.js`
  - `server/src/validators/authValidator.js` (`.strict()` where safe)
- **Backend Changes:**
  - Enforce Origin/Referer allowlist + timing-safe `X-CSRF-Token` double-submit validation on cookie-authenticated routes (`POST /api/auth/refresh`, `POST /api/auth/logout`, `POST /api/auth/logout-all`).
  - Update CORS `allowedHeaders` in `app.js` to include `'X-CSRF-Token'`, returning `403` `AppError` for disallowed origins.
  - Keep `authRateLimiter` cleanly tuned for refresh/logout-all without blocking normal multi-tab bootstrap reloads (or add a separate `refreshRateLimiter`, e.g. `60` req / `15m`).
- **Security Considerations:**
  - Requests missing valid `Origin`/`Referer` OR valid `X-CSRF-Token` header fail with `403` before touching DB sessions.
  - Razorpay webhook (`/api/payments/webhook`) remains untouched (raw HMAC, no cookie/CSRF middleware).
- **Required Tests:**
  - Cross-origin rejected (`403`), missing/mismatched `X-CSRF-Token` rejected (`403`), valid `Origin` + matching CSRF token succeeds (`200`), preflight `OPTIONS` includes `Access-Control-Allow-Credentials: true`.
- **Acceptance Criteria:**
  - Automated CSRF & CORS tests pass across all `/api/auth/*` endpoints.

---

## Stage 3.4 — Frontend In-Memory Token Store & Single-Flight Axios Refresh

- **Files Involved:**
  - `client/src/services/api.js`
  - `client/src/services/authService.js`
  - `client/src/context/AuthContext.jsx`
- **Frontend Changes:**
  - Set `withCredentials: true` on `api` in `api.js`.
  - Remove `localStorage` and `sessionStorage` JWT persistence from `AuthContext.jsx` (add explicit one-time `localStorage.removeItem('fitzone_auth_token')` & `sessionStorage.removeItem('fitzone_auth_token')` cleanup on mount).
  - Keep `accessToken` and `csrfToken` exclusively in memory (`useRef` + `useState` in `AuthContext`), exposed to `api.js` via `configureApiAuth({ getToken, getCsrfToken, setAuthSession, onUnauthorized })`.
  - On initial mount (`hydrateSession`), call `authService.refresh()` (`POST /api/auth/refresh`) coordinated via `navigator.locks` (when available) + `BroadcastChannel('fitzone_auth')` so reloading multiple open tabs coordinates cleanly without token-reuse false positives.
  - Implement single-flight `refreshPromise` inside `api.js` response interceptor for `401` responses:
    - Skip retry if `_retry` is already `true` or URL matches `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/forgot-password`, `/auth/reset-password` (preventing infinite loops).
    - Replay queued requests once `refreshPromise` resolves with the new in-memory access token; clear session cleanly if refresh fails.
  - Add `logoutAll()` to `authService.js` and `AuthContext.jsx`.
- **Required Tests:**
  - Unit tests verifying `localStorage`/`sessionStorage` remain empty after `login`, `register`, and `refresh`; reload bootstrap via `/auth/refresh`; concurrent `401` calls trigger exactly **1** `/auth/refresh` and replay queued requests; refresh `401` clears session without infinite loop; `/login` wrong-password `401` does not invoke `/refresh`.
- **Acceptance Criteria:**
  - Existing and new `client/tests/*.test.js` suites pass; `vite build` succeeds.

---

## Stage 3.5 — Frontend UI Alignment & Auth Flows

- **Files Involved:**
  - `client/src/pages/auth/LoginPage.jsx`
  - `client/src/pages/auth/SignupPage.jsx`
  - `client/src/pages/user/UserProfilePage.jsx`
  - `client/src/layouts/DashboardLayout.jsx`, `client/src/layouts/AdminLayout.jsx` (no layout redesign; optional "Logout All Devices" trigger on `UserProfilePage.jsx`)
  - `client/vite.config.js` (optional `/api` proxy review for local dev convenience)
- **Frontend Changes:**
  - Ensure `UserProfilePage.jsx` after `PUT /users/change-password` explicitly clears local session (`clearSession()` / redirects to `/login` with clear toast `"Password updated. Please sign in with your new password."`) OR displays clean re-auth prompt matching Step 2 `tokenVersion` revocation so users never stay on a stale unauthenticated tab.
  - Optionally add a "Log Out All Devices" security action button inside `UserProfilePage.jsx` calling `logoutAll()`.
  - Confirm `ProtectedRoute` and `RoleRoute` preserve `?plan=` redirects cleanly while `AuthContext.loading` runs silent `/auth/refresh` on page reload.
- **Required Tests:**
  - `UserProfilePage` password-change session reset test, `SignupPage`/`LoginPage` redirect tests, `AdminEnquiriesPage` RBAC tests.
- **Acceptance Criteria:**
  - Zero regressions in Stitch UI design, redirect preservation (`?plan=yearly`), or Razorpay checkout modal flows.

---

## Stage 3.6 — End-to-End Test Matrix & Browser QA Verification

Verify **all 14 required test scenarios** (backend automated + frontend automated + live browser):
1. Login & signup cookie issuance (`HttpOnly` cookie set; no JWT in `localStorage`/`sessionStorage`).
2. Cookie security flags verified per environment (`HttpOnly`, `Path=/api/auth`, `SameSite`, `Secure` in production).
3. Short-lived access-token verification (`15m`) and natural expiration (`401` triggering transparent refresh).
4. Successful `/api/auth/refresh` rotating cookie + DB `RefreshTokenRecord` + returning new access JWT.
5. Old refresh-token rejection (`401`) after rotation.
6. Refresh-token reuse detection immediately revoking the entire `tokenFamily` (`401` + `revokedReason: 'reuse_detected'`).
7. Concurrent refresh requests (single tab parallel API `401`s + simulated concurrent backend refresh requests — single-flight wins cleanly without corrupting state).
8. Single-device `logout` (clears current device only) vs `logout-all` (revokes all devices).
9. Multiple-device sessions verified independently in DB + API tests.
10. Password change (`PUT /users/change-password`) & password reset invalidating all active refresh sessions + bumped `tokenVersion`.
11. Admin account deactivation (`isActive: false`) immediately rejecting both access (`403`) and refresh attempts (`403`/`401`), staying revoked after reactivation (`401`).
12. CSRF (`Origin` + `X-CSRF-Token`) and CORS (`credentials: true`, `403` origin rejection) enforcement.
13. Admin & normal user RBAC across `/admin/*` and `/dashboard/*` after silent refresh.
14. Full page reload (`F5`) in browser restoring authenticated customer and admin sessions seamlessly via `HttpOnly` cookie (`0` tokens in `localStorage` or `sessionStorage`).

---

## Migration & Rollback Strategy

### Safe Rollout / Migration
1. Existing users with Step 2 `localStorage` tokens: on first load of the upgraded client, `AuthContext` clears `fitzone_auth_token` from Web Storage and calls `/auth/refresh` (receiving `401` once -> clean redirect to `/login` to establish an `HttpOnly` cookie session). No DB user records or passwords are altered.
2. Backend retains `User.tokenVersion` checks seamlessly for both `accessToken` (`tv`) and `RefreshSession` (`tokenVersionSnapshot`).
3. Ensure `JWT_ACCESS_EXPIRES_IN` defaults cleanly if unset so existing `.env` files do not crash on boot (while `JWT_SECRET` strength checks remain intact).

### Safe Rollback
1. If an unexpected production cookie compatibility issue arises (e.g., third-party cookie blocking on a split-domain deploy before setting up a same-site proxy):
   - Revert frontend `AuthContext` / `api.js` commit cleanly while keeping backend `RefreshSession` tables non-blocking (`User` schema unchanged), OR toggle a same-site `/api` reverse proxy at CDN/hosting layer without modifying token logic.
   - Because `RefreshSession` and `RefreshTokenRecord` are additive collections and existing `User.tokenVersion` stays untouched, database rollback requires zero destructive migrations.
