# FitZone Authentication Architecture (Phase 11C – Step 3 Target Design)

**Status:** Design & Audit Deliverable (Pre-Implementation Blueprint)  
**Scope:** Transition from `localStorage`/`sessionStorage` long-lived Bearer JWTs to **short-lived in-memory Access Tokens + rotating `HttpOnly` Refresh Token Cookies** with multi-device session management, reuse detection, CSRF defense, and `User.tokenVersion` compatibility.

---

## 1. Complete Audit of Existing Authentication Implementation

Every symbol and behavior below reflects the current FitZone codebase after Phase 11C Step 2 completion.

### 1.1 Backend Inventory

| Component | File & Location | Current Responsibility |
|---|---|---|
| JWT Env Validation | `server/src/config/env.js` (`resolveJwtSecret`, `env.JWT_SECRET`, `env.JWT_EXPIRES_IN`, `env.TRUST_PROXY`) | Validates `JWT_SECRET` in `production` (`>= 32` chars, rejects placeholders). Default `JWT_EXPIRES_IN` is `'7d'`. No refresh-token or cookie env configuration exists yet. |
| App & CORS Setup | `server/src/app.js` (`L20-L49`) | Applies `app.set('trust proxy', env.TRUST_PROXY)`, `helmet()`, `express.json({ limit: '16kb' })`, and `cors({ origin, credentials: true, methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'] })`. No `cookie-parser` or CSRF middleware is installed. |
| User Schema | `server/src/models/User.js` (`L38-L55`) | Stores `passwordHash` (`select: false`), `role` (`'user'` / `'admin'`), `isActive`, `tokenVersion` (`default: 0`, `min: 0`), `resetPasswordToken`, `resetPasswordExpires`. |
| User Repository | `server/src/repositories/userRepository.js` | Provides `normalizeUserDoc()` (defaults missing `tokenVersion` to `0`), `incrementTokenVersion()`, `updateById(..., { incrementTokenVersion })`, and atomic `consumeResetTokenAndUpdatePassword()`. |
| Auth Service | `server/src/services/authService.js` | `signJwt(user, expiresIn)` signs `{ sub: user.id, role: user.role, tv: tokenVersion }` with `HS256`. `register()` mints default `JWT_EXPIRES_IN` (`7d`); `login()` mints `'30d'` (`rememberMe: true`) or `JWT_EXPIRES_IN` (`7d`). `logout(userId)` and `resetPassword()` call `incrementTokenVersion()`. |
| Auth Controller & Routes | `server/src/controllers/authController.js`, `server/src/routes/authRoutes.js` | Exposes `POST /api/auth/register` *(note: backend path is `/register`, not `/signup`)*, `POST /api/auth/login`, `POST /api/auth/logout` (`protect`), `GET /api/auth/me` (`protect`), `POST /api/auth/forgot-password`, `POST /api/auth/reset-password/:token`. No `/refresh` or `/logout-all` routes exist. |
| Auth & Role Middleware | `server/src/middlewares/authMiddleware.js`, `server/src/middlewares/roleMiddleware.js` | `protect` reads `Authorization: Bearer <token>`, verifies HS256 JWT, loads DB user, rejects missing (`401`) or deactivated (`403`) accounts, enforces `decoded.tv === currentTokenVersion` (`401`), and attaches DB-authoritative `sanitizeUser(user)` to `req.user`. |
| Profile / Password Service | `server/src/services/userService.js` | `changePassword()` verifies current password and calls `userRepository.incrementTokenVersion()`, invalidating all active JWTs without issuing a new session token. `updateProfile()` leaves `tokenVersion` untouched. |
| Admin Deactivation | `server/src/services/adminService.js` | `updateUser(..., { isActive: false })` and `deleteUser()` soft-deactivation pass `incrementTokenVersion: true` inside MongoDB transactions. |
| Rate Limiters | `server/src/middlewares/rateLimitMiddleware.js` | `authRateLimiter` allows `30` requests / `15m` (`1000` in `test`) on auth routes and `PUT /api/users/change-password`. |

### 1.2 Frontend Inventory

| Component | File & Location | Current Responsibility |
|---|---|---|
| Token Storage & Provider | `client/src/context/AuthContext.jsx` (`L14-L148`) | Stores JWT under `fitzone_auth_token` in `localStorage` (`register()`, `login({ rememberMe: true })`) or `sessionStorage` (`login({ rememberMe: false })`). On mount, if a stored token exists, calls `GET /api/auth/me` (`authService.getMe()`). `isAuthenticated` is `Boolean(user && token)`. |
| Axios Client & Interceptors | `client/src/services/api.js` (`L1-L63`) | Configures `axios.create({ baseURL: VITE_API_URL || 'http://localhost:5000/api', timeout: 15000 })` **without `withCredentials: true`**. Request interceptor injects `Authorization: Bearer <token>`. Response interceptor invokes `unauthorizedHandler()` (`clearSession()`) on any `401`. |
| Auth API Wrapper | `client/src/services/authService.js` | Calls `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`, `/auth/forgot-password`, `/auth/reset-password/:token`. |
| Route Guards | `client/src/components/common/ProtectedRoute.jsx`, `client/src/components/common/RoleRoute.jsx` | Both wait for `loading === false` while bootstrapping, then enforce `isAuthenticated` (`/login`) and `user.role` (`fallbackPath='/dashboard'`). |
| Auth Pages | `client/src/pages/auth/LoginPage.jsx`, `client/src/pages/auth/SignupPage.jsx` | Preserve `?plan=<slug>` / `location.state.from` redirects via `utils/authRedirect.js`. |
| Authenticated Consumers | `Navbar.jsx`, `DashboardLayout.jsx`, `AdminLayout.jsx`, `MembershipPage.jsx`, `UserOverviewPage.jsx`, `UserProfilePage.jsx`, `AdminUsersPage.jsx` | Consume `user`, `isAuthenticated`, `logout`, and `refreshUser()` via `useAuth()`. Notice `UserProfilePage.jsx` calls `PUT /users/change-password` and keeps the user on the page, though the active JWT is now invalidated on subsequent requests (`tokenVersion` bumped in Step 2). |

---

## 2. Target Authentication Architecture

### 2.1 Token Separation Model

| Credential | Format | Storage Location | Lifetime | Transport | Purpose |
|---|---|---|---|---|---|
| **Access Token** | Signed `HS256` JWT (`{ sub, role, tv, sid, type: 'access' }`) | **Frontend React memory only** (`AuthContext` closure/ref via `api.js` `tokenGetter`; zero Web Storage) | Short-lived (e.g., **`15m`** configurable via `JWT_ACCESS_EXPIRES_IN`) | `Authorization: Bearer <token>` header | Authorizes API requests with minimal stateless verification window + DB `user`/`tokenVersion` check. |
| **Refresh Token** | Opaque 32-byte CSPRNG token (`crypto.randomBytes(32).toString('hex')` prefixed/paired with `sid` or `<sessionId>.<secret>`) | **`HttpOnly` Cookie** (`fitzone_rt`); **SHA-256 hash stored in MongoDB** `RefreshSession` | Long-lived (standard e.g. `7d`, `rememberMe: 30d`, admin capped e.g. `12h`–`24h`) | Cookie scoped strictly to `/api/auth` | Silent session restoration on page reload and single-use access-token renewal with rotation. |
| **CSRF Defense Token** *(if cross-site cookie mode enabled)* | Non-sensitive random token (`32` bytes hex) or signed double-submit cookie | Readable `fitzone_csrf` cookie + in-memory header | Matches refresh session | `X-CSRF-Token` header on cookie-authenticated `POST` (`/auth/refresh`, `/auth/logout`, `/auth/logout-all`) | Prevents cross-site state-changing cookie abuse when paired with `Origin`/`Referer` allowlisting. |

*Note on existing `JWT_EXPIRES_IN`:* Step 3 introduces a separate `JWT_ACCESS_EXPIRES_IN` (e.g. `15m`) for access tokens while preserving `REFRESH_TOKEN_TTL_DAYS` / `REFRESH_REMEMBER_TTL_DAYS` and keeping Step 1 `JWT_EXPIRES_IN` fallback support for backwards compatibility during staged rollout.

### 2.2 End-to-End Request & Refresh Flow

```text
[Browser Mount / Reload]
   │
   ├─► AuthContext.hydrateSession():
   │     POST /api/auth/refresh (withCredentials: true, X-CSRF-Token / Origin check)
   │        ├─ 200 OK ──► Server rotates refresh token in DB, sets new HttpOnly cookie,
   │        │             returns { accessToken, token, user, session }
   │        │             Frontend stores accessToken in memory ONLY, hydrates user state.
   │        └─ 401/403 ──► Unauthenticated visitor (render public routes or redirect /login).
   │
[Protected API Call]
   │
   ├─► Axios Request Interceptor attaches Authorization: Bearer <inMemoryAccessToken>
   ├─► Server `protect`: verifies HS256 JWT + DB user.isActive + user.tokenVersion
   └─► On HTTP 401 (expired access token):
         Axios Response Interceptor queues concurrent failed requests behind ONE single-flight
         POST /api/auth/refresh promise:
           ├─ Refresh succeeds ──► updates in-memory token, replays queued requests transparently.
           └─ Refresh fails (401/403) ──► clearSession(), reject queue, redirect to /login.
```

---

## 3. Cookie Security Strategy

- **Flags:**
  - `httpOnly: true` — unreadable via `document.cookie`.
  - `secure: env.NODE_ENV === 'production'` — transmitted exclusively over HTTPS in production (`localhost` HTTP remains functional in local dev).
  - `path: '/api/auth'` — cookie is never transmitted to `/api/plans`, `/api/payments`, `/api/contact`, or static assets, shrinking ambient cookie exposure.
  - `sameSite`:
    - **Recommended Same-Site Deployment (`fitzone.in` + `api.fitzone.in` or reverse proxy `/api`):** `SameSite=Lax` (blocks CSRF on cross-origin XHR/fetch POSTs automatically).
    - **Cross-Site Split Domains (e.g. `vercel.app` + `onrender.com`):** Must use `SameSite=None; Secure` (otherwise browsers reject cookies on cross-site XHR), configured cleanly via `COOKIE_SAME_SITE` env (`lax` default in local same-site proxy dev, `none` if cross-site).
    - **Local Dev Vite Note:** Configure `client/vite.config.js` optional `/api` proxy (or same-host `localhost` cookie behavior) carefully: cookies on `localhost` share across ports (`5000` <-> `5173`), though `SameSite=Lax` treats `localhost:5173` -> `localhost:5000` as same-site cleanly! Adding Vite proxy `/api` -> `http://localhost:5000` also eliminates cross-port preflights in dev.
  - `domain`: Configurable optional `COOKIE_DOMAIN` (omitted by default so cookies stay host-only unless subdomain sharing is explicitly configured).
  - **Expiration & Clearing:** Persistent cookie sets `maxAge` matching session TTL when `rememberMe: true` (or session cookie / bounded `maxAge` when `rememberMe: false`). Clearing calls `res.clearCookie(COOKIE_NAME, { httpOnly, secure, sameSite, path: '/api/auth', ...(domain ? { domain } : {}) })` with **identical attributes** so browsers always evict it.

---

## 4. Database Design (`RefreshSession` Collection)

New Mongoose model: `server/src/models/RefreshSession.js`

| Field | Type | Constraints / Default | Purpose |
|---|---|---|---|
| `sessionId` | `String` | `required`, `unique: true`, UUID v4 | Publicly safe opaque session identifier (also safe to embed as `sid` claim in access JWT for UI "current session" display/audit). |
| `userId` | `ObjectId` | `ref: 'User'`, `required`, indexed | Owner user reference (`ADMIN` or `user`). |
| `tokenFamily` | `String` | `required`, UUID v4, indexed | Groups all rotated tokens belonging to one login lineage; enables instant family-wide revocation on replay detection. |
| `tokenHash` | `String` | `required`, `unique: true`, `select: false` | SHA-256 hex digest of the **currently valid** opaque refresh secret (`crypto.createHash('sha256').update(rawToken).digest('hex')`). Never stored plaintext. |
| `rotatedFromHash` | `String` | `default: null`, indexed (`sparse`) | Optional hash of immediately prior token in this session (supports atomic forensic audit; or short-lived grace check *only* if multi-tab locking weren't used — see Security §5.5). |
| `tokenVersionSnapshot` | `Number` | `required`, `min: 0` | Snapshot of `User.tokenVersion` at issuance/rotation; if `user.tokenVersion !== session.tokenVersionSnapshot`, session is immediately treated as revoked even before explicit sweep. |
| `userAgent` | `String` | `trim`, `maxlength: 300`, `default: ''` | Truncated device/browser descriptor (e.g., `"Chrome / Windows"`). |
| `ipAddress` | `String` | `trim`, `maxlength: 64`, `default: ''` | Client IP captured from `req.ip` (respecting `TRUST_PROXY`) for security audit. |
| `createdAt` | `Date` | `default: Date.now` | Original login timestamp for this device session. |
| `lastUsedAt` | `Date` | `default: Date.now` | Timestamp of most recent refresh rotation. |
| `expiresAt` | `Date` | `required`, indexed | Absolute expiry deadline for this session (e.g., `+7d`, `+30d`, or `+12h` for admin). |
| `revokedAt` | `Date` | `default: null` | Timestamp when session/family was revoked (`null` = active). |
| `revokedReason` | `String` | `enum: ['', 'logout', 'logout_all', 'password_change', 'password_reset', 'admin_deactivated', 'reuse_detected', 'expired', 'session_cap']`, `default: ''` | Audit reason explaining session termination. |
| `reuseDetectedAt` | `Date` | `default: null` | Timestamp recorded if a previously rotated token was replayed against this family. |
| `purgeAt` | `Date` | `required` | Future retention cleanup date (e.g. `expiresAt + 7 days`) so **revoked/rotated records remain queryable for reuse detection** until well past token expiry, after which MongoDB TTL deletes stale rows automatically. |

### Indexes & TTL Strategy

1. `{ tokenHash: 1 }` — `unique: true` (fast `O(1)` lookup on `/refresh` and `/logout`).
2. `{ sessionId: 1 }` — `unique: true`.
3. `{ userId: 1, revokedAt: 1, expiresAt: -1 }` — fast active-session count / list / cap enforcement and `logout-all` updates.
4. `{ tokenFamily: 1, revokedAt: 1 }` — fast family-wide revocation upon reuse detection.
5. `{ rotatedFromHash: 1 }` — `{ sparse: true }` (or `PreviousRefreshToken` tombstone lookup: see §5.4 for why retaining used-token hashes in a small `usedTokenHashes` / `RefreshTokenHistory` or keeping rotated records matters!).
   - **Critical Schema Insight for Reuse Detection:** If rotating a session simply overwrites `tokenHash` on the same `RefreshSession` document without retaining prior hashes, a replayed *stale* token wouldn't match `tokenHash` cleanly unless either:
     - **Option 1 (Cleanest & Recommended):** Keep `RefreshSession` as the **session parent** (`sessionId`, `tokenFamily`, `currentTokenHash`, `revokedAt`, `expiresAt`) + `usedTokenHashes: [String]` (capped/or small `UsedRefreshToken` sub-doc/collection indexed by `{ tokenHash: 1 }` with `purgeAt` TTL!). Wait — a dedicated indexed `RefreshTokenRecord` (one doc per token generation with `{ tokenHash, tokenFamily, sessionId, userId, usedAt, revokedAt, expiresAt, purgeAt }`) makes **replay detection trivial AND atomic**:
       - On `/refresh`: `findOneAndUpdate({ tokenHash: incomingHash, usedAt: null, revokedAt: null, expiresAt: { $gt: now } }, { $set: { usedAt: now } })`:
         - If matched -> **legitimate first use!** Issue & insert rotated token doc (`usedAt: null`, same `tokenFamily` & `sessionId`), update session `lastUsedAt`, return new pair.
         - If `null` -> look up `{ tokenHash: incomingHash }`:
           - If found with `usedAt != null` -> **REUSE ATTACK DETECTED!** Atomically execute `updateMany({ tokenFamily }, { $set: { revokedAt: now, revokedReason: 'reuse_detected', reuseDetectedAt: now } })`, clear cookie, return `401`.
           - If missing / expired / already revoked -> clear cookie, return `401`.
   - **TTL Index:** `{ purgeAt: 1 }` with `{ expireAfterSeconds: 0 }` where `purgeAt = new Date(expiresAt + 7 days)`. This ensures **already-used tokens are NOT prematurely purged while the token family could still be active**, preserving reuse detection for the full session lifecycle!

---

## 5. Comprehensive Security Analysis (All 10 Controls)

1. **CSRF Protection:**
   - *Why `HttpOnly` isn't enough:* Browsers automatically attach `HttpOnly` cookies to matching-origin/same-site/cross-site requests depending on `SameSite`.
   - *Defense-in-Depth:*
     1. Require `Origin` (or fallback `Referer`) matching `allowedOrigins` on `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/logout-all` (reject missing/unknown origins from browsers with `403`).
     2. Issue a CSRF token (`fitzone_csrf` non-HttpOnly cookie + response body field) and require `X-CSRF-Token` header equality (`crypto.timingSafeEqual`) on cookie-authenticated POST mutations (`/refresh`, `/logout`, `/logout-all`). Remember CSRF tokens protect `/refresh` and `/logout*`; regular `/api/payments/*` & `/api/admin/*` remain immune because they still require an `Authorization: Bearer <inMemoryAccessToken>` header (unreachable to simple cross-site forms/requests without CORS preflight approval).
     3. Rate-limit `/api/auth/refresh` and `/api/auth/logout-all`.

2. **XSS Considerations:**
   - Removing `localStorage`/`sessionStorage` stops an XSS payload from extracting a 7–30 day JWT and exfiltrating it offline (`AuthContext` holds `accessToken` strictly inside JavaScript closure/React state & module getter ref — never exposed on `window`, DOM, or storage).
   - *Limitation acknowledged:* Active XSS on the page can still invoke `fetch`/`api` during the victim's open tab (`withCredentials: true` or reading module scope), and steal the short-lived token in memory until refresh/revocation. Therefore, React auto-escaping, zero `dangerouslySetInnerHTML`, strict Zod validation, `helmet()` CSP hardening (future), and `escapeHtml` remain mandatory layers.

3. **Refresh-Token Theft:**
   - Raw refresh tokens are hashed with `SHA-256` before persistence; a MongoDB read leak cannot forge usable refresh cookies.
   - Rotating on every `/refresh` shrinks the replay window of a stolen cookie to a single use (and alerts via family revocation as soon as the legitimate user's next refresh collides).
   - Optionally cap active concurrent sessions per user (e.g., max `5`–`10` oldest-evicted) to bound abuse.

4. **Refresh-Token Replay Attacks & Reuse Detection:**
   - Using one token document per generation (`usedAt: null`) consumed atomically via `findOneAndUpdate`, any second presentation of an already-rotated `tokenHash` immediately revokes the **entire `tokenFamily`** (`revokedReason: 'reuse_detected'`), forcing the legitimate owner and attacker out cleanly on next check.

5. **Token Rotation Race Conditions:**
   - Atomic MongoDB `findOneAndUpdate({ tokenHash, usedAt: null, revokedAt: null, expiresAt: { $gt: now } }, { $set: { usedAt: now } })` guarantees **at most one** concurrent request can consume a refresh token.
   - Transaction or rollback compensation: if generating/inserting the child rotated token fails after marking `usedAt`, perform rotation inside a MongoDB transaction (`session.withTransaction`) matching FitZone's existing Phase 7/8A transaction pattern so the token is never marked `usedAt` without its replacement child existing!

6. **Concurrent Refresh Requests (Single Tab + Multi-Tab Browser Reloads):**
   - **Within one tab:** Multiple components (`UserOverviewPage`, `MembershipSummary`, `payments`) mount together and fire parallel API calls. When an access token is expired (`401`), `api.js` stores **one shared `refreshPromise`** so only **1** `POST /api/auth/refresh` runs while all parallel `401` callers await the same promise and replay with the new `Bearer` token.
   - **Across multiple open tabs on reload:** Two tabs hitting `POST /api/auth/refresh` at `t=0` with the same initial cookie would race into reuse detection!
     - *Solution (Two-Part):*
       1. **Frontend Cross-Tab Lock / Broadcast:** Use `navigator.locks.request('fitzone_auth_refresh', ...)` (progressive fallback to a short timestamp lock / `BroadcastChannel('fitzone_auth')`) so Tab 2 waits for Tab 1's refresh to finish and receives the freshly minted in-memory `accessToken` directly over `BroadcastChannel` (`auth` event only carries the short-lived `15m` token transiently in memory between same-origin tabs—never persisted to `localStorage`!).
       2. **Grace fallback note:** Never rely on weakening reuse detection on the server without cross-tab locking; keeping server-side consumption strictly atomic preserves security even against non-browser attacker races.

7. **Cookie Security:**
   - Dedicated helper (`utils/authCookies.js`) centralizes cookie creation/clearing flags (`httpOnly: true`, `secure`, `sameSite`, `path: '/api/auth'`, `maxAge`), preventing option mismatch on `clearCookie`.

8. **CORS with Credentials:**
   - `server/src/app.js` already enables `credentials: true` and strict origin allowlist (`env.CLIENT_URL`).
   - Add `'X-CSRF-Token'` to `allowedHeaders` (`['Content-Type', 'Authorization', 'X-CSRF-Token']`).
   - Reject unknown origins with HTTP `403` `AppError` (instead of `500`), while keeping Razorpay webhooks (`/api/payments/webhook`) server-to-server without cookie auth.
   - Frontend `api.js` sets `withCredentials: true` on the Axios instance.

9. **Compatibility with Existing `User.tokenVersion` (Step 2 Hardening):**
   - Access tokens keep `{ sub, role, tv, sid }` (`HS256`). `protect` continues checking `user.isActive` (`403`) and `decoded.tv === currentTokenVersion` (`401`).
   - Refresh sessions store `tokenVersionSnapshot: user.tokenVersion`. During `/api/auth/refresh`:
     - Verify `user` exists & `user.isActive === true`.
     - Verify `session.tokenVersionSnapshot === currentUserTokenVersion`. If `changePassword()`, `resetPassword()`, `logout-all`, or admin `isActive: false` bumped `User.tokenVersion`, **ALL existing refresh sessions for that user automatically fail verification and get revoked cleanly**, while **single-device `/api/auth/logout`** only revokes the current device's `RefreshSession` (`sessionId` / `tokenFamily`) without disrupting other logged-in devices!
   - *Best of both worlds:* Single-device logout revokes the specific refresh session (and optionally blacklists or lets the short `15m` access token expire, or bumps `tokenVersion` ONLY when `logout-all` / password change / reset / admin deactivation occurs!). Look closely at that design nuance:
     - **Important Architectural Clarification:** Under Step 2 (without sessions), `logout` incremented `User.tokenVersion`, which automatically logged out **every device** because all devices shared `tokenVersion`. In Step 3 (with separate per-device sessions):
       - **`POST /api/auth/logout`** revokes **ONLY the current device's `RefreshSession`** (+ clears cookie + clears client in-memory access token) OR optionally tracks `revokedSession` check in `protect()` using `sid` on the access JWT! Look how clean checking `sid` (when present) OR `RevokedSession` short cache / DB check is:
         - Because `protect()` ALREADY executes `userRepository.findById(decoded.sub)` (`1` fast `_id` lookup per request), passing `{ user, sessionActive }` OR checking `refreshSessionRepo.isSessionActive(decoded.sid)` guarantees **even the `15m` access token on the logged-out device fails IMMEDIATELY (`401`) on `POST /api/auth/logout`, while all other devices keep their valid `sid` sessions untouched!**
       - **`POST /api/auth/logout-all`**, **`changePassword`**, **`resetPassword`**, and **admin deactivation** atomically increment `User.tokenVersion` AND bulk-revoke all active `RefreshSession` documents for `userId`!

10. **Session Expiration & Revocation:**
    - `admin` sessions enforce stricter bounds (e.g. ignore `30d` `rememberMe` and cap admin refresh session TTL to `12h`–`24h`, access token `15m`).
    - All revoked reasons are audited via `revokedAt` and `revokedReason`.

---

## 6. Proposed API Contract Changes

All routes remain under `/api/auth` (keeping `POST /api/auth/register` as canonical; optionally alias `/api/auth/signup` if external callers expect it, while `client/src/services/authService.js` continues calling `/auth/register`):

| Endpoint | Request | Auth / Checks | Success Response & Cookies |
|---|---|---|---|
| `POST /api/auth/register` | `{ name, email, phone, password }` | `authRateLimiter`, `validateBody` | `201`: Sets `HttpOnly` refresh cookie (`fitzone_rt`) + `fitzone_csrf` cookie; creates `RefreshSession` (1st device); JSON `{ success: true, message, user, token: accessToken, accessToken, csrfToken }` *(keeping `token` alias preserves existing test & contract compatibility)*. |
| `POST /api/auth/login` | `{ email, password, rememberMe? }` | `authRateLimiter`, `validateBody` | `200`: Sets `fitzone_rt` + `fitzone_csrf` cookies; creates new `RefreshSession` (`sessionId`, `tokenFamily`, device `userAgent`, `ipAddress`, admin TTL cap); JSON `{ success: true, message, user, token: accessToken, accessToken, csrfToken }`. |
| `POST /api/auth/refresh` | Cookie `fitzone_rt` + `X-CSRF-Token` | `authRateLimiter`, CSRF Origin + token check | `200`: Atomically consumes current `RefreshTokenRecord`, checks `user.isActive` & `tokenVersionSnapshot === user.tokenVersion`, mints rotated refresh token (new cookie) + new `15m` access JWT; JSON `{ success: true, user, token: accessToken, accessToken, csrfToken }`. Rejects invalid/expired/replayed tokens with `401` and clears cookies. |
| `POST /api/auth/logout` | Cookie `fitzone_rt` +/or `Bearer` + CSRF check | CSRF check + `protect` (or optional Bearer/cookie extraction so logout works even if short access token just expired!) | `200`: Marks current device's `tokenFamily` / `sessionId` `revokedAt: now, revokedReason: 'logout'`; clears `fitzone_rt` and `fitzone_csrf` cookies; returns `{ success: true, message: 'Logged out successfully.' }`. Does **not** revoke other devices. |
| `POST /api/auth/logout-all` | `Bearer` + CSRF check | `protect`, CSRF check, `authRateLimiter` | `200`: Atomically increments `User.tokenVersion` AND revokes **every** active `RefreshSession` for `req.user.id` (`revokedReason: 'logout_all'`); clears current cookies; returns `{ success: true, message: 'Logged out from all devices.', revokedSessions }`. |
| `GET /api/auth/me` | `Authorization: Bearer <accessToken>` | `protect` (`HS256` + `isActive` + `tv` + active `sid` check) | `200`: `{ success: true, user }` (unchanged contract). |
| `PUT /api/users/change-password` | Existing payload | `protect`, `authRateLimiter` | `200`: Increments `User.tokenVersion` + revokes all `RefreshSession` records for `userId` (`password_change`). *(Recommend UX choice in Stage 3.5: either rotate into a fresh current-device session/cookie on password change OR intentionally clear client session & redirect to `/login`.)* |

---

## 7. Frontend Migration Design

1. **`AuthContext.jsx`:**
   - Remove `TOKEN_STORAGE_KEY`, `readStoredToken()`, `persistToken()`, and all references to `localStorage`/`sessionStorage` for token storage (run one-time cleanup `localStorage.removeItem('fitzone_auth_token')` & `sessionStorage.removeItem('fitzone_auth_token')` on bootstrap so upgrading users never retain stale tokens).
   - Keep `accessToken` solely in React `useRef` (`tokenRef`) / state (`setAccessToken`), alongside `csrfToken` in ref, exposed via `configureApiAuth({ getToken, getCsrfToken, setAuthTokens, onUnauthorized })`.
   - **`hydrateSession()` on reload:** Always call `POST /api/auth/refresh` (coordinated via `navigator.locks` / `BroadcastChannel` for multi-tab reload safety). If `200`, store rotated in-memory `accessToken` + `user`; if `401`/`403`, set `user = null`, `accessToken = null`, `loading = false`.
   - Add `logoutAll()` action in `AuthContext` wired to `POST /auth/logout-all` (with button in Profile/Security section in Stage 3.5).
2. **`client/src/services/api.js`:**
   - Set `withCredentials: true` on `axios.create(...)`.
   - Attach `Authorization: Bearer <token>` on normal API requests when `getToken()` returns a non-null access token; attach `X-CSRF-Token` on `/auth/refresh`, `/auth/logout`, `/auth/logout-all`.
   - **Single-Flight Response Interceptor & Infinite Loop Guard:**
     - Never attempt token refresh if `error.config._retry === true` OR if the failing URL is `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/forgot-password`, or `/auth/reset-password`.
     - If `status === 401` on any other endpoint:
       - If `!refreshPromise`, create `refreshPromise = performSilentRefresh().finally(() => { refreshPromise = null; })`.
       - Await `refreshPromise`; on success, set `originalConfig._retry = true`, overwrite `originalConfig.headers.Authorization`, and retry `api(originalConfig)`.
       - On refresh rejection, call `onUnauthorized()` (`clearSession()`) once and reject.
3. **Route Guards (`ProtectedRoute.jsx`, `RoleRoute.jsx`):**
   - Continue showing `<Loading />` while `AuthContext.loading` runs silent `/auth/refresh` on page reload, preventing premature `/login` flashes.
4. **Razorpay Checkout (`client/src/pages/user/UserMembershipPage.jsx`):**
   - Razorpay calls (`/payments/create-order`, `/payments/verify`) use `api` automatically; if an access token expires while the Razorpay Checkout modal is open (`>15m`), Axios automatically refreshes the access token transparently before `/payments/verify` executes!
