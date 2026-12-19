# FitZone — Comprehensive Software Architecture & Implementation Plan

**Project Name:** FitZone  
**Document Purpose:** Senior Full-Stack Architectural Blueprint & Phased Execution Plan  
**Source Inputs:** `PRD.md` and `design-preference/stitch_fitzone_premium_gym_platform/`  
**Target Stack:** React.js (Vite) + Tailwind CSS + Express.js + Node.js + MongoDB Atlas (Mongoose) + Razorpay  

---

## 1. Requirements & Design Analysis

### 1.1 PRD Requirements Summary (`PRD.md`)
FitZone is a full-stack gym membership management platform supporting three personas (**Guest**, **Registered Member (`user`)**, **Administrator (`admin`)**) across four functional pillars:
1. **Public Marketing Website:** Six responsive pages (`Home`, `About`, `Services`, `Trainers`, `Membership`, `Contact`) with dynamic membership pricing fetched from MongoDB and a validated contact inquiry form.
2. **Authentication & RBAC:** Registration, login, logout, `bcrypt` password hashing, stateless JWT authentication, forgot/reset password with time-limited hashed tokens, protected client routes, and `user` vs `admin` role guards.
3. **Membership & Razorpay Payment Engine:** Three database-configurable plans (`Monthly` — 1 Month, `Half-Yearly` — 6 Months, `Yearly` — 12 Months). Server-side Razorpay order creation using authoritative DB prices, Razorpay Checkout modal on frontend, HMAC-SHA256 signature verification, raw-body Razorpay webhooks, idempotent duplicate payment prevention, and post-verification activation/extension.
4. **Role-Specific Dashboards:**
   - **User Dashboard:** Overview, current membership, start/expiry dates, remaining days calculation, renewal workflow, payment history, profile management (name, phone, change password), and logout.
   - **Admin Dashboard:** KPI overview (Total Users, Active Memberships, Expired Memberships, Total Revenue), User Management, Membership Management, Plan Management (live DB pricing/features/active toggles), and Payment Management.

### 1.2 Google Stitch UI/UX Analysis (`design-preference/`)
Inspection of `fitzone_design_system.md` and all 10 exported HTML screens inside `design-preference/stitch_fitzone_premium_gym_platform/` confirms the following visual system and structure:

- **Color Tokens (`tailwind.config`):**
  - Surfaces: `surface` (`#080808`), `surface-secondary` (`#151515`), `surface-card` (`#1B1B1B`), `surface-elevated` (`#242424`)
  - Accents & Text: `primary` / `neon-lime` (`#B6FF00`), `on-primary` (`#080808`), `primary-container` (`#243600`), `on-primary-container` (`#D6FF8B`), `on-surface` (`#FFFFFF`), `on-surface-muted` (`#A0A0A0`)
  - Borders & Semantic Status: `outline` (`#2C2C2C`), `outline-strong` (`#474646`), `success` (`#B6FF00`), `warning` (`#FACC15`), `error` (`#FF5449`)
- **Typography Scale:**
  - Headings: `Bebas Neue` (`display-xl` 72px/32px mobile, `display-lg` 56px/32px, `headline-lg` 40px/28px, `headline-md` 30px, `headline-sm` 24px), uppercase with wide tracking.
  - Body/Labels/Titles: `Inter` (`title-lg` 20px, `title-md` 18px, `body-lg` 16px, `body-md` 15px, `body-sm` 14px, `label-lg` 14px, `label-md` 12px, `label-sm` 11px), with `tabular-nums` on prices, dates, and KPIs.
- **Shape, Elevation & Motion:**
  - Radii: `4px` (`sm`), `8px` (`DEFAULT` buttons/inputs), `12px` (`md` cards/tables), `16px` (`lg`), `9999px` (`full` status pills).
  - Depth via tonal layering + `1px` `outline` borders (`#2C2C2C`) and subtle neon glow (`0 0 24px rgba(182, 255, 0, 0.18)`) reserved for primary CTAs and the `MOST POPULAR` Yearly card.
  - Transitions: `150ms ease-out` (`state-change`) and `250ms cubic-bezier(0.2, 0, 0, 1)` (`surface-enter`).
- **Layout Archetypes Observed:**
  1. **Public Shell (`home`, `about`, `services`, `trainers`, `membership`, `contact`):** Sticky `80px` (`h-20`) translucent obsidian navbar (`bg-surface/95 border-b border-outline`, logo with bolt icon + `FITZONE`, 6 nav links, `Login` + `Join Now` actions, mobile hamburger drawer) + full-bleed alternating `#080808`/`#151515` sections inside `max-w-7xl mx-auto px-6` + 4-column footer (`Brand`, `Navigation`, `Member Portal`, `Contact`) with copyright bar.
  2. **Auth Split Shell (`login`, `signup`):** 2-column desktop grid (`lg:grid-cols-2`), left panel with dark fitness photo overlay, brand mark, and motivational headline; right panel with centered `max-w-md` form and mobile-only header.
  3. **Portal Shell (`user_dashboard`, `admin_dashboard`):** Persistent `260px` (`lg:w-[260px]`) left sidebar (`bg-surface-secondary border-r border-outline`) with brand mark, horizontal-scrollable nav on mobile / vertical nav on desktop, bottom `Logout` link, and `max-w-6xl` workspace.
- **Reusable Component Markers (`data-component-id`):**
  - `button-primary`, `button-secondary`, `button-tertiary`, `button-with-icon`
  - `input-field-text`, `input-field-icon`
  - `card-elevated`, `card-action`
  - `badge-status-success` (and warning/error pill variants)
  - `table-standard`
- **Assets:** Stitch HTML files currently reference remote `lh3.googleusercontent.com/aida/...` image URLs and Google `Material Symbols Outlined` icons (no local `assets/` directory was exported).

---

## 2. System Architecture

### 2.1 High-Level Architecture Diagram

```text
+-------------------------------------------------------------------------+
|                       CLIENT SPA (React + Vite)                         |
|  Tailwind CSS | React Router DOM | Axios | Lucide React | Hot Toast     |
|  AuthContext (JWT + User) | Public / Auth / User / Admin Views          |
+------------------------------------+------------------------------------+
                                     | HTTPS REST JSON
                                     | Authorization: Bearer <JWT>
                                     v
+------------------------------------+------------------------------------+
|                    BACKEND API (Node.js + Express.js)                   |
|  Helmet | CORS (Allowlist) | Rate Limiter | Raw Webhook Route Parser    |
|  Auth Middleware (JWT) | Role Middleware (RBAC) | Validation Middleware |
|  Controllers -> Services (Auth, Plan, Membership, Payment, Admin)       |
+-----------------+------------------------------------+------------------+
                  | Mongoose ODM                       | HTTPS SDK & HMAC
                  v                                    v
+-----------------+------------------+   +-------------+------------------+
|          MongoDB Atlas             |   |            Razorpay            |
|  Collections:                      |   |  1. Orders API (Server->Rzp)   |
|  - users                           |   |  2. Checkout JS (Client->Rzp)  |
|  - plans                           |   |  3. Signature Verify (Server)  |
|  - memberships                     |   |  4. Webhooks (Rzp->Server)     |
|  - payments                        |   +--------------------------------+
+------------------------------------+
```

### 2.2 Component Communication Protocols
1. **Frontend <-> Backend:**
   - All data mutations and queries flow through a centralized Axios instance (`src/services/api.js`) configured with `VITE_API_BASE_URL`.
   - Axios request interceptor injects `Authorization: Bearer <jwt>` from `AuthContext`/storage.
   - Axios response interceptor catches `401 Unauthorized` (expired/invalid token) to log out and redirect cleanly, and surfaces server messages via `react-hot-toast`.
2. **Backend <-> MongoDB Atlas:**
   - Connected at boot via `mongoose.connect(process.env.MONGO_URI)` with schema validation, compound/unique indexes, and atomic updates (`findOneAndUpdate`) for payment state transitions.
3. **Backend <-> Razorpay <-> Frontend:**
   - **Never** trust client amounts or payment completion status.
   - Backend creates the Razorpay Order using `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` and DB plan price.
   - Frontend loads `https://checkout.razorpay.com/v1/checkout.js`, passes `order_id` and public `keyId`, and sends the returned signature tuple back to the backend.
   - Backend verifies signatures via HMAC-SHA256 (`RAZORPAY_KEY_SECRET` for checkout callback; `RAZORPAY_WEBHOOK_SECRET` for webhooks) before activating any membership.

---

## 3. Frontend Implementation Plan

### 3.1 Proposed Folder Structure (`client/`)

```text
client/
├── index.html                        # Google Fonts (Bebas Neue, Inter) + Razorpay Checkout script
├── package.json
├── tailwind.config.js                # Exact Stitch color, typography, spacing, radius tokens
├── postcss.config.js
├── vite.config.js
├── .env.example                      # VITE_API_BASE_URL
└── src/
    ├── main.jsx                      # BrowserRouter, AuthProvider, Toaster root
    ├── App.jsx                       # Route definitions & code-splitting
    ├── index.css                     # Tailwind directives + global dark surface/scrollbar styles
    ├── assets/
    │   └── images/                   # Downloaded/localized gym & trainer images
    ├── config/
    │   └── constants.js              # App constants, status labels, nav items
    ├── context/
    │   └── AuthContext.jsx           # User state, token persistence, login/register/logout/refresh
    ├── hooks/
    │   └── useAuth.js                # Convenience hook for AuthContext
    ├── services/
    │   ├── api.js                    # Axios instance + JWT & error interceptors
    │   ├── authService.js            # /api/auth/* calls
    │   ├── planService.js            # /api/plans/* calls
    │   ├── membershipService.js      # /api/memberships/* calls
    │   ├── paymentService.js         # /api/payments/* calls + Razorpay loader helper
    │   ├── userService.js            # /api/users/* calls
    │   ├── adminService.js           # /api/admin/* calls
    │   └── contactService.js         # /api/contact call
    ├── utils/
    │   ├── formatters.js             # INR currency (₹999), DD MMM YYYY dates, remaining days
    │   └── validators.js             # Client-side form validation helpers
    ├── layouts/
    │   ├── PublicLayout.jsx          # Sticky Navbar + <Outlet /> + 4-col Footer
    │   ├── AuthLayout.jsx            # 50/50 Split photo/form layout
    │   └── DashboardLayout.jsx       # 260px Sidebar + mobile header/logout + <Outlet />
    ├── components/
    │   ├── common/
    │   │   ├── BrandLogo.jsx         # Bolt icon + FITZONE wordmark
    │   │   ├── Button.jsx            # primary, secondary, tertiary, icon variants
    │   │   ├── InputField.jsx        # Text & icon-prefixed inputs + password toggle
    │   │   ├── StatusBadge.jsx       # Active, Expiring, Expired, Paid, Pending, Failed pills
    │   │   ├── DataTable.jsx         # Responsive dark table wrapper (table-standard)
    │   │   ├── Modal.jsx             # Accessible dark modal dialog for Admin actions/confirmations
    │   │   ├── LoadingSpinner.jsx    # Consistent neon-lime loader/skeletons
    │   │   └── EmptyState.jsx        # Empty table/no-membership placeholder
    │   ├── routes/
    │   │   ├── ProtectedRoute.jsx    # Requires authenticated user
    │   │   └── RoleRoute.jsx         # Requires role === 'admin' (or specified role)
    │   ├── public/
    │   │   ├── Navbar.jsx            # Desktop nav, auth-aware CTA (Login/Join vs Dashboard), mobile menu
    │   │   ├── Footer.jsx            # 4-column footer matching Stitch
    │   │   └── PlanCard.jsx          # Monthly/Half-Yearly/Yearly card + "MOST POPULAR" highlight
    │   ├── dashboard/
    │   │   ├── MembershipSummaryCard.jsx  # Current plan, start/expiry dates, remaining days, Renew CTA
    │   │   └── ProfileSettingsForm.jsx    # Profile edit (name/phone) + Change password form
    │   └── admin/
    │       ├── KpiCard.jsx           # 4 KPI stat cards (Users, Active, Expired, Revenue)
    │       ├── PlanEditModal.jsx     # Edit DB plan price, description, features, isActive
    │       ├── MembershipActionModal.jsx  # Grant/Extend/Cancel membership
    │       └── UserManageModal.jsx   # Toggle user active status & role
    └── pages/
        ├── public/
        │   ├── HomePage.jsx
        │   ├── AboutPage.jsx
        │   ├── ServicesPage.jsx
        │   ├── TrainersPage.jsx
        │   ├── MembershipPage.jsx
        │   └── ContactPage.jsx
        ├── auth/
        │   ├── LoginPage.jsx
        │   ├── RegisterPage.jsx
        │   ├── ForgotPasswordPage.jsx
        │   └── ResetPasswordPage.jsx
        ├── checkout/
        │   └── CheckoutPage.jsx      # Selected plan summary + Razorpay Checkout trigger
        ├── dashboard/
        │   └── UserDashboardPage.jsx # Tabs/sections: Overview, My Membership, Payments, Profile
        └── admin/
            └── AdminDashboardPage.jsx # Tabs/sections: Overview, Users, Memberships, Plans, Payments
```

### 3.2 Google Stitch Design-to-React Page Mapping

| Stitch Export Folder | Target React Page | Layout Wrapper | Key Adaptations from Static HTML |
| :--- | :--- | :--- | :--- |
| `home_fitzone/code.html` | `HomePage.jsx` (`/`) | `PublicLayout` | Replace hardcoded plan prices with live `GET /api/plans` data; convert `<a>` links to `<Link>`; swap Material icons for Lucide. |
| `about_fitzone/code.html` | `AboutPage.jsx` (`/about`) | `PublicLayout` | Convert static hero, story, mission/vision, stats, and 3 philosophy cards into clean semantic JSX. |
| `services_fitzone/code.html` | `ServicesPage.jsx` (`/services`) | `PublicLayout` | Render 6 service cards from structured data array (`Strength`, `Personal Training`, `Cardio`, `Weight Loss`, `Muscle Building`, `Functional`). |
| `trainers_fitzone/code.html` | `TrainersPage.jsx` (`/trainers`) | `PublicLayout` | Render 4 trainer cards with `object-top` portrait framing and `"Book Assessment"` routing to `/contact`. |
| `membership_fitzone/code.html` | `MembershipPage.jsx` (`/membership`) | `PublicLayout` | Hydrate 3 cards from MongoDB (`GET /api/plans`). `"Choose Plan"` routes to `/checkout?planId=...` (or `/register?planId=...` if guest). |
| `contact_fitzone/code.html` | `ContactPage.jsx` (`/contact`) | `PublicLayout` | Wire Contact form to `POST /api/contact` with loading state, validation, and `react-hot-toast` confirmation. |
| `login_fitzone/code.html` | `LoginPage.jsx` (`/login`) | `AuthLayout` | Connect form to `POST /api/auth/login`; route `"Forgot password?"` to `/forgot-password` (fixing Stitch's `Contact.html` link); redirect by role (`admin` -> `/admin`, `user` -> `/dashboard` or pending checkout). |
| `signup_fitzone/code.html` | `RegisterPage.jsx` (`/register`) | `AuthLayout` | Connect form to `POST /api/auth/register` with Password/Confirm Password match validation; preserve selected `planId` redirect. |
| *(Gap — PRD Required)* | `ForgotPasswordPage.jsx` (`/forgot-password`) & `ResetPasswordPage.jsx` (`/reset-password/:token`) | `AuthLayout` | Built using Stitch's exact `AuthLayout` + `InputField` + `button-primary` tokens. |
| `user_dashboard_fitzone/code.html` | `UserDashboardPage.jsx` (`/dashboard/*`) | `DashboardLayout` | Hydrate Membership Summary, Remaining Days, Payment History (`GET /api/memberships/my-current`, `/api/payments/my-history`), inline/modal Razorpay renewal, plus **Profile Management** section (`#profile`) and mobile logout button. |
| `admin_dashboard_fitzone/code.html` | `AdminDashboardPage.jsx` (`/admin/*`) | `DashboardLayout` | Hydrate 4 KPIs (`GET /api/admin/stats`) + segmented views/tables for **Users**, **Memberships** (extend/grant/cancel), **Plans** (update DB prices/features), and **Payments** (filter/search). |

### 3.3 Routing, State Management & Auth Handling
- **Route Table:**
  - Public: `/`, `/about`, `/services`, `/trainers`, `/membership`, `/contact`
  - Auth (redirect away if already logged in): `/login`, `/register` (alias `/signup`), `/forgot-password`, `/reset-password/:token`
  - Protected (`user` or `admin`): `/checkout`, `/dashboard`, `/dashboard/membership`, `/dashboard/payments`, `/dashboard/profile`
  - Admin Only (`role === 'admin'`): `/admin`, `/admin/users`, `/admin/memberships`, `/admin/plans`, `/admin/payments`
  - Fallback: `*` -> 404 Not Found view styled in FitZone dark aesthetic.
- **AuthContext State:** `{ user, token, isAuthenticated, isLoading, login, register, logout, refreshUser }`. On app mount, if `token` exists, call `GET /api/auth/me` to validate session and hydrate fresh user role/profile before rendering protected routes.
- **Material Symbols -> Lucide React Icon Mapping:**
  - `bolt` -> `Zap`, `menu` -> `Menu`, `close` -> `X`, `arrow_forward` -> `ArrowRight`, `arrow_outward` -> `ArrowUpRight`, `check_circle` -> `CheckCircle2`, `mail` -> `Mail`, `lock` -> `Lock`, `visibility`/`visibility_off` -> `Eye`/`EyeOff`, `call` -> `Phone`, `location_on`/`pin_drop` -> `MapPin`, `dashboard` -> `LayoutDashboard`, `card_membership` -> `CreditCard`, `receipt_long` -> `Receipt`, `person` -> `User`, `logout` -> `LogOut`, `group` -> `Users`, `verified` -> `BadgeCheck`, `event_busy` -> `CalendarX`, `currency_rupee` -> `IndianRupee`, `search` -> `Search`, `person_add` -> `UserPlus`, `fitness_center` -> `Dumbbell`, `local_fire_department` -> `Flame`, `schedule` -> `Clock`, `workspace_premium` -> `Award`, `air` -> `Wind`, `target` -> `Target`.

---

## 4. Backend Implementation Plan

### 4.1 Proposed Folder Structure (`server/`)

```text
server/
├── package.json
├── .env.example                      # PORT, MONGO_URI, JWT_SECRET, RAZORPAY_*, CLIENT_URL, SMTP_*
└── src/
    ├── server.js                     # Entry point: connect DB, start HTTP server, graceful shutdown
    ├── app.js                        # Express app setup, security middleware, webhook raw route ordering
    ├── config/
    │   ├── db.js                     # Mongoose Atlas connection with retry/logging
    │   ├── env.js                    # Startup validation of required environment variables
    │   └── razorpay.js               # Configured Razorpay SDK instance
    ├── models/
    │   ├── User.js
    │   ├── Plan.js
    │   ├── Membership.js
    │   ├── Payment.js
    │   └── ContactInquiry.js         # Recommended model for Contact form persistence
    ├── middlewares/
    │   ├── authMiddleware.js         # Verify JWT, check user exists & isActive
    │   ├── roleMiddleware.js         # requireRole('admin')
    │   ├── validateMiddleware.js     # Request schema validation runner (Zod / express-validator)
    │   ├── rateLimitMiddleware.js    # Auth & payment endpoint rate limiting
    │   └── errorMiddleware.js        # 404 handler + centralized JSON error formatter
    ├── services/
    │   ├── authService.js            # Register, login, forgot/reset token generation
    │   ├── membershipService.js      # Activate/extend membership atomically, sync expiry, compute days
    │   ├── paymentService.js         # Create order, HMAC verify, webhook handler, idempotency
    │   └── emailService.js           # Password reset & contact notification email helper
    ├── controllers/
    │   ├── authController.js
    │   ├── userController.js
    │   ├── planController.js
    │   ├── membershipController.js
    │   ├── paymentController.js
    │   ├── adminController.js
    │   └── contactController.js
    ├── routes/
    │   ├── authRoutes.js
    │   ├── userRoutes.js
    │   ├── planRoutes.js
    │   ├── membershipRoutes.js
    │   ├── paymentRoutes.js
    │   ├── adminRoutes.js
    │   └── contactRoutes.js
    ├── validators/
    │   ├── authValidator.js
    │   ├── userValidator.js
    │   ├── paymentValidator.js
    │   ├── adminValidator.js
    │   └── contactValidator.js
    └── seeds/
        └── seedDatabase.js           # Idempotent seeding for Monthly/Half-Yearly/Yearly plans + Admin user
```

### 4.2 Authentication & Authorization Architecture
- **Password Hashing:** `bcrypt.hash(password, 12)` in `User` pre-save hook or `authService`; `bcrypt.compare()` during login and password change. `passwordHash` has `select: false` so it is never leaked.
- **JWT Structure:** Signed with `JWT_SECRET` (HS256), payload `{ sub: user._id, role: user.role }`, expiry `JWT_EXPIRES_IN` (e.g., `7d` or `1d`, adjustable if "Remember me" is checked).
- **Auth Middleware:** Extracts Bearer token, verifies signature, queries `User.findById(decoded.sub)` to ensure user wasn't deleted or suspended (`isActive === false`), and attaches `req.user`.
- **RBAC Middleware:** `requireRole(...allowedRoles)` checks `req.user.role` and returns `403 Forbidden` if unauthorized. Registration and `PUT /api/users/profile` strictly whitelist fields (`name`, `email`, `phone`, `password`) so `role` cannot be mass-assigned.

### 4.3 REST API Endpoints & Validation

| Domain | Endpoints (from `PRD.md` Section 8) | Validation & Error Rules |
| :--- | :--- | :--- |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password/:token` | Email format, password min 8 chars, phone format; `409` duplicate email; `401` invalid credentials; generic `200` on forgot-password to prevent email enumeration. |
| **Users** | `GET /api/users/profile`, `PUT /api/users/profile`, `PUT /api/users/change-password` | Validate `name` (2–80 chars), `phone`; verify `currentPassword` before updating password. |
| **Plans** | `GET /api/plans`, `GET /api/plans/:id` | Validate Mongo ObjectId on `:id`; return `404` if missing; filter `isActive: true` by default on public route. |
| **Memberships** | `GET /api/memberships/my-current`, `GET /api/memberships/my-history` | Lazy-sync expired status if `endDate <= now`; compute `remainingDays = Math.max(0, Math.ceil((endDate - now) / 86400000))`. |
| **Payments** | `POST /api/payments/create-order`, `POST /api/payments/verify`, `POST /api/payments/webhook`, `GET /api/payments/my-history` | Validate `planId` exists & `isActive`; verify HMAC signatures; webhook route uses `express.raw()` before global `express.json()`. |
| **Admin** | `GET /api/admin/stats`, `GET/PATCH/DELETE /api/admin/users/:id`, `GET/POST/PATCH /api/admin/memberships/:id`, `GET/POST/PATCH /api/admin/plans/:id`, `GET /api/admin/payments` | Strict `authMiddleware` + `requireRole('admin')`; self-demotion/self-deactivation guard on `PATCH/DELETE /api/admin/users/:id`; pagination bounds (`page >= 1`, `limit <= 100`). |
| **Contact (Recommended)** | `POST /api/contact` | Validate `name`, `phone`, `email`, `message`; persist inquiry & optionally send confirmation email. |

---

## 5. Database Architecture (MongoDB Atlas + Mongoose)

### 5.1 Entity Relationship Diagram

```text
[users] 1 --------< * [memberships] * >-------- 1 [plans]
   |                        ^                        ^
   |                        | (0..1)                 |
   1                        |                        |
   +--------< * [payments] *+------------------------+
```

### 5.2 Collection Specifications

1. **`users`**
   - **Fields:** `name` (String, required, trim), `email` (String, required, unique, lowercase, trim), `phone` (String, trim), `passwordHash` (String, required, `select: false`), `role` (String, enum `['user', 'admin']`, default `'user'`), `isActive` (Boolean, default `true`), `resetPasswordToken` (String, `select: false`), `resetPasswordExpires` (Date, `select: false`), `timestamps: true`.
   - **Indexes:** `{ email: 1 }` (unique), `{ role: 1, isActive: 1 }`.

2. **`plans`**
   - **Fields:** `name` (String, required, unique), `slug` (String, required, unique, enum `['monthly', 'half-yearly', 'yearly']`), `description` (String, required), `price` (Number, required, min `0`, INR rupees), `currency` (String, default `'INR'`), `durationMonths` (Number, required, enum `[1, 6, 12]`), `durationDays` (Number, required, min `1`), `features` (`[String]`, default `[]`), `isPopular` (Boolean, default `false`), `isActive` (Boolean, default `true`), `timestamps: true`.
   - **Indexes:** `{ slug: 1 }` (unique), `{ isActive: 1, durationMonths: 1 }`.
   - **Initial Seed Values (Aligned with Stitch):**
     - `monthly`: `Monthly Plan`, ₹999, 1 Month (`30` days), `isPopular: false`
     - `half-yearly`: `Half-Yearly Plan`, ₹4,999, 6 Months (`180` days), `isPopular: false`
     - `yearly`: `Yearly Plan`, ₹8,999, 12 Months (`365` days), `isPopular: true`

3. **`memberships`**
   - **Fields:** `userId` (ObjectId, ref `'User'`, required), `planId` (ObjectId, ref `'Plan'`, required), `paymentId` (ObjectId, ref `'Payment'`, default `null`), `startDate` (Date, required), `endDate` (Date, required), `status` (String, enum `['active', 'expired', 'cancelled']`, default `'active'`), `autoDerivedExpiry` (Boolean, default `true`), `notes` (String, trim), `timestamps: true`.
   - **Indexes:** `{ userId: 1, status: 1, endDate: -1 }`, `{ status: 1, endDate: 1 }`.

4. **`payments`**
   - **Fields:** `userId` (ObjectId, ref `'User'`, required), `planId` (ObjectId, ref `'Plan'`, required), `membershipId` (ObjectId, ref `'Membership'`, default `null`), `razorpayOrderId` (String, required, unique), `razorpayPaymentId` (String, default `undefined` so sparse unique works cleanly), `razorpaySignature` (String, `select: false`), `amount` (Number, required, min `0`, INR), `currency` (String, default `'INR'`), `status` (String, enum `['pending', 'paid', 'failed', 'refunded']`, default `'pending'`), `verifiedVia` (String, enum `['checkout', 'webhook', null]`, default `null`), `paymentMethod` (String), `failureReason` (String), `paidAt` (Date), `timestamps: true`.
   - **Indexes:** `{ razorpayOrderId: 1 }` (unique), `{ razorpayPaymentId: 1 }` (unique, `sparse: true`), `{ userId: 1, createdAt: -1 }`, `{ status: 1, paidAt: -1 }`.

> **Important Mongoose Sparse Index Note:** In `payments`, leave `razorpayPaymentId` `undefined` (omitted) rather than `null` on `pending` records so MongoDB's `{ unique: true, sparse: true }` index never collides across multiple pending orders.

---

## 6. Razorpay Payment Integration Plan

### 6.1 End-to-End Lifecycle

1. **Plan Selection (Client):** User clicks `"Choose Plan"` on `/membership` or `"Renew Membership"` in `/dashboard`. Guest users are routed through `/register` or `/login` preserving `planId` before landing on `/checkout`.
2. **Order Creation (`POST /api/payments/create-order`):**
   - Backend authenticates `req.user`, looks up `Plan.findOne({ _id: planId, isActive: true })`.
   - Computes `amountInPaise = Math.round(plan.price * 100)`.
   - Calls `razorpay.orders.create({ amount: amountInPaise, currency: 'INR', receipt: ... , notes: { userId, planId } })`.
   - Persists a `Payments` document with `status: 'pending'`, `amount: plan.price`, and `razorpayOrderId`.
   - Returns `{ orderId, amount: amountInPaise, currency: 'INR', keyId: process.env.RAZORPAY_KEY_ID, plan, userPrefill }`.
3. **Razorpay Checkout (Client):**
   - Opens `new window.Razorpay(options)` with `key`, `amount`, `currency`, `order_id`, `name: 'FitZone'`, `prefill`, `theme: { color: '#B6FF00' }`, and `handler` + `modal.ondismiss` callbacks.
4. **Signature Verification (`POST /api/payments/verify`):**
   - Receives `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`.
   - Verifies that the `Payments` record belongs to `req.user._id`.
   - Computes `expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex')` and compares using `crypto.timingSafeEqual`. Invalid signature -> `400 Bad Request` (no membership activation).
5. **Webhook Verification (`POST /api/payments/webhook`):**
   - Mounted with `express.raw({ type: 'application/json' })` **before** `express.json()`.
   - Verifies `x-razorpay-signature` against raw `req.body` buffer using `RAZORPAY_WEBHOOK_SECRET` via `crypto.timingSafeEqual`.
   - Handles `payment.captured` (runs the exact same idempotent activation service as `/verify` with `verifiedVia: 'webhook'`) and `payment.failed` (updates `status: 'failed'` and `failureReason`).
6. **Atomic Membership Activation & Duplicate Prevention:**
   - Inside a MongoDB session/transaction (or atomic conditional lock):
     ```text
     findOneAndUpdate(
       { razorpayOrderId, status: { $in: ['pending', 'failed'] } },
       { $set: { status: 'paid', razorpayPaymentId, verifiedVia, paidAt: new Date() } },
       { new: true }
     )
     ```
   - If `findOneAndUpdate` returns `null`, check if payment is already `paid`: if so, return `200 OK` immediately (idempotent replay, **zero** duplicate membership creation/extension!).
   - Otherwise, fetch the user's latest `active` membership where `endDate > now`:
     - **Extend Active:** Set `newEndDate = new Date(existing.endDate.getTime() + plan.durationDays * 86400000)` on existing membership (or create a linked renewal record starting at `existing.endDate`) and link `payment.membershipId`.
     - **New / Expired:** Create a new `Membership` with `startDate = now`, `endDate = now + plan.durationDays * 86400000`, `status: 'active'`, and link `payment.membershipId`.
7. **Failed & Abandoned Payment Handling:**
   - Razorpay checkout `payment.failed` event or webhook `payment.failed` updates the `pending` payment record to `failed` (only if not already `paid`) and shows an actionable error toast with retry option.

---

## 7. Phased Development Roadmap

### Phase 1: Project Initialization
- **Objective:** Establish dual-package workspace (`client/` and `server/`), Git hygiene, and environment configuration.
- **Tasks:** Initialize Git repo & `.gitignore`; scaffold `client/` (Vite + React) and `server/` (Node/Express); create `.env.example` files for both; define npm dev scripts.
- **Files to Create:** `.gitignore`, `client/package.json`, `client/.env.example`, `server/package.json`, `server/.env.example`, `README.md`.
- **Dependencies:** Node.js LTS, Git, MongoDB Atlas & Razorpay test accounts provisioned.
- **Expected Output:** Clean folder structure with both apps booting skeleton entry points.
- **Testing Requirements:** Verify `vite` dev server and `node` server boot without syntax errors.
- **Completion Criteria:** Clean initial commit with zero secrets tracked in Git.

### Phase 2: Frontend Foundation
- **Objective:** Codify the Google Stitch design system, layouts, routing skeleton, and shared UI primitives.
- **Tasks:** Configure `tailwind.config.js` with Stitch colors, `Bebas Neue`/`Inter` font tokens, spacing, and radii; load Google Fonts in `index.html`; localize image assets; build `PublicLayout`, `AuthLayout`, `DashboardLayout`, `Button`, `InputField`, `StatusBadge`, `DataTable`, `Modal`, `BrandLogo`, and `Toaster` styling; set up React Router DOM & Axios instance.
- **Files to Create:** `client/tailwind.config.js`, `client/index.html`, `client/src/index.css`, `client/src/services/api.js`, `client/src/layouts/*`, `client/src/components/common/*`, `client/src/App.jsx`.
- **Dependencies:** Phase 1.
- **Expected Output:** Navigable shell with dark obsidian/neon-lime theme and responsive mobile drawer.
- **Testing Requirements:** Visual check at `375px`, `768px`, and `1280px` viewports against `fitzone_design_system.md`.
- **Completion Criteria:** All design tokens match Stitch verbatim; zero console warnings.

### Phase 3: Public Website Pages
- **Objective:** Implement all 6 public pages matching `design-preference/` HTML templates.
- **Tasks:** Build `HomePage`, `AboutPage`, `ServicesPage`, `TrainersPage`, `MembershipPage` (with `PlanCard`), and `ContactPage`; wire Navbar active states and Footer links; prepare dynamic plan fetch hook (falling back gracefully until backend is live).
- **Files to Create:** `client/src/pages/public/*.jsx`, `client/src/components/public/*.jsx`, `client/src/services/planService.js`, `client/src/services/contactService.js`.
- **Dependencies:** Phase 2.
- **Expected Output:** Complete pixel-faithful public marketing website.
- **Testing Requirements:** Cross-viewport responsiveness check, link navigation check, Contact form validation check.
- **Completion Criteria:** All 6 public pages match Stitch layouts and copy cleanly.

### Phase 4: Authentication UI and Backend
- **Objective:** Deliver full-stack registration, login, logout, forgot/reset password, JWT auth, and RBAC.
- **Tasks:** Build Express app pipeline (`app.js`, CORS allowlist, `helmet`, rate limiter, `errorMiddleware`), `authMiddleware`, `roleMiddleware`, `authController`, `authService`, `authRoutes`, `authValidator`, `emailService`; build frontend `AuthContext`, `ProtectedRoute`, `RoleRoute`, `LoginPage`, `RegisterPage`, `ForgotPasswordPage`, `ResetPasswordPage`.
- **Files to Create:** `server/src/app.js`, `server/src/server.js`, `server/src/middlewares/*`, `server/src/controllers/authController.js`, `server/src/services/authService.js`, `server/src/services/emailService.js`, `server/src/routes/authRoutes.js`, `server/src/validators/authValidator.js`, `client/src/context/AuthContext.jsx`, `client/src/components/routes/*`, `client/src/pages/auth/*.jsx`.
- **Dependencies:** Phase 2, Phase 5 (for User persistence; can stub/pair closely with Phase 5).
- **Expected Output:** Working JWT login/register/reset flows and protected routes.
- **Testing Requirements:** Postman tests for `201`, `401`, `403`, `409`, token expiry, and password reset token reuse rejection.
- **Completion Criteria:** Plain-text passwords never stored or returned; protected & admin routes enforce RBAC.

### Phase 5: MongoDB Integration
- **Objective:** Connect MongoDB Atlas and implement all Mongoose models, indexes, and seed scripts.
- **Tasks:** Implement `db.js`, `User.js`, `Plan.js`, `Membership.js`, `Payment.js`, `ContactInquiry.js`; write idempotent `seedDatabase.js` for the 3 core plans (`Monthly`, `Half-Yearly`, `Yearly`) and default Admin user.
- **Files to Create:** `server/src/config/db.js`, `server/src/config/env.js`, `server/src/models/*.js`, `server/src/seeds/seedDatabase.js`.
- **Dependencies:** Phase 1.
- **Expected Output:** Live MongoDB Atlas connection with indexed collections and seeded plans.
- **Testing Requirements:** Run seed script twice to verify idempotency; confirm unique indexes on `email`, `slug`, `razorpayOrderId`, and sparse `razorpayPaymentId`.
- **Completion Criteria:** Models validate invalid inputs and database seeds cleanly.

### Phase 6: Membership Management
- **Status:** Completed (Plans & Membership Core; `/api/contact` deferred separately).
- **Objective:** Implement plan retrieval, active membership queries, expiry sync, and renewal extension logic.
- **Tasks:** Build `planController`, `planRoutes`, `membershipService` (`getCurrentMembershipWithRemainingDays`, `activateOrExtendMembership`, `syncExpiredMemberships`), `membershipController`, `membershipRoutes`, `contactController`, `contactRoutes`; connect `MembershipPage` and `HomePage` plan preview to live `/api/plans`.
- **Implemented Files & Notes:**
  - Backend: `planRepository.js`, `membershipRepository.js` (with optional Mongoose `session` support for Phase 7 transactions), `planService.js`, `membershipService.js` (lifecycle states `active`/`scheduled`/`expired`/`cancelled`, lazy expiry sync, continuous coverage remaining-days math, internal-only `activateOrExtendMembership` preserving separate renewal records), `planController.js`, `membershipController.js`, `planRoutes.js`, `membershipRoutes.js`, `planValidator.js`, `membershipValidator.js`, `validateMiddleware.js` (`validateParams`/`validateQuery`), `app.js`, `server.js` (`seedPlans()` on boot), and `server/tests/membership.test.js`.
  - Frontend: `planService.js`, `membershipService.js`, `useActivePlans.js`, `formatters.js`, `StatusBadge.jsx`, `MembershipSummaryCard.jsx`, `PlanShowcaseGrid.jsx`, plus DB-connected `HomePage.jsx`, `MembershipPage.jsx`, `UserOverviewPage.jsx`, and `UserMembershipPage.jsx` (resolving `?plan=<slug>` in memory; activation strictly reserved for Phase 7 Razorpay verification).
- **Dependencies:** Phase 3, Phase 4, Phase 5.
- **Expected Output:** Live DB-driven pricing on frontend and accurate membership status/remaining-days API.
- **Testing Requirements:** Unit/API tests verifying remaining-days math, expiry transition, and active-extension date addition.
- **Completion Criteria:** Changing a plan price in MongoDB immediately updates `/membership` and `/`.

### Phase 7: Razorpay Integration
- **Status:** Completed (Razorpay Test Mode integration, crash-safe order creation, capture verification, webhook deduplication, MongoDB ACID settlement, and Payment History UI).
- **Objective:** Implement secure end-to-end Razorpay payment processing with signature & webhook verification.
- **Tasks:** Configure `razorpay.js`; implement `paymentService` (`createOrder`, `verifyCheckoutSignature`, `handleWebhook`, atomic `activateMembershipFromPayment`), `paymentController`, `paymentRoutes` (mounting `/webhook` with `express.raw()`); build `CheckoutPage.jsx` and Razorpay checkout helper (`paymentService.js`).
- **Implemented Files & Notes:**
  - Backend: `config/razorpay.js`, `config/env.js`, `models/Payment.js` (`schemaVersion` 1/2 compatibility, partial unique indexes), `models/Membership.js` (partial unique `paymentId`), `models/WebhookEvent.js`, `seeds/migratePhase7Indexes.js`, `repositories/paymentRepository.js`, `repositories/webhookEventRepository.js`, `validators/paymentValidator.js`, `middlewares/rateLimitMiddleware.js` (`paymentRateLimiter`), `services/paymentService.js` (mandatory UUID `idempotencyKey`, heartbeat lease & receipt reconciliation, Checkout HMAC + Razorpay `payments.fetch`/`orders.fetch`, raw webhook HMAC + `x-razorpay-event-id` + `order.paid` `orders.fetchPayments`, MongoDB ACID `session.withTransaction`), `controllers/paymentController.js`, `routes/paymentRoutes.js`, `app.js`, and `tests/payment.test.js`.
  - Frontend: `services/paymentService.js`, `components/ui/StatusBadge.jsx` (`paid`/`pending`/`failed`), integrated Razorpay Checkout on `pages/user/UserMembershipPage.jsx` (`/dashboard/membership?plan=<slug>`, no separate `/checkout` page), and `pages/user/UserPaymentsPage.jsx` (`/dashboard/payments`).
- **Dependencies:** Phase 4, Phase 5, Phase 6.
- **Expected Output:** Complete Razorpay test-mode payment -> verification -> membership activation flow.
- **Testing Requirements:** Test valid checkout, tampered signature (`400`), duplicate `/verify` + webhook replay (single activation), and `payment.failed` handling via Postman/ngrok.
- **Completion Criteria:** Zero duplicate activations; zero secret keys in frontend bundle.

### Phase 8: User Dashboard
- **Objective:** Deliver the complete member portal matching Stitch + PRD Profile Management.
- **Tasks:** Implement `userController` & `userRoutes` (`/profile`, `/change-password`); build `UserDashboardPage.jsx`, `MembershipSummaryCard.jsx`, `ProfileSettingsForm.jsx`, payment history table, one-click renewal flow, and desktop/mobile logout.
- **Files to Create:** `server/src/controllers/userController.js`, `server/src/routes/userRoutes.js`, `server/src/validators/userValidator.js`, `client/src/services/userService.js`, `client/src/components/dashboard/*.jsx`, `client/src/pages/dashboard/UserDashboardPage.jsx`.
- **Dependencies:** Phase 4, Phase 6, Phase 7.
- **Expected Output:** Authenticated members can manage their subscription, renew, view payments, and update profile/password.
- **Testing Requirements:** Verify expired vs active vs no-membership states, profile updates, and password change validation.
- **Completion Criteria:** All User Dashboard features in `PRD.md` Section 5 & Stitch sidebar links work end-to-end.

### Phase 9: Admin Dashboard
- **Objective:** Deliver the full admin operations console protected by `admin` RBAC.
- **Tasks:** Implement `adminController` & `adminRoutes` (KPI aggregation, user search/suspend/role update, membership manual grant/extend/cancel, plan price/feature/status CRUD, payment history filters); build `AdminDashboardPage.jsx`, `KpiCard.jsx`, `PlanEditModal.jsx`, `MembershipActionModal.jsx`, `UserManageModal.jsx`.
- **Files to Create:** `server/src/controllers/adminController.js`, `server/src/routes/adminRoutes.js`, `server/src/validators/adminValidator.js`, `client/src/services/adminService.js`, `client/src/components/admin/*.jsx`, `client/src/pages/admin/AdminDashboardPage.jsx`.
- **Dependencies:** Phase 4, Phase 6, Phase 7.
- **Expected Output:** Admins can monitor KPIs and manage users, memberships, plans, and payments.
- **Testing Requirements:** Verify `403` when accessed by `user` role; test plan price edit reflecting in new Razorpay orders; verify self-demotion guard.
- **Completion Criteria:** All Admin Dashboard features in `PRD.md` Section 6 work accurately.

### Phase 10: Testing and Security
- **Objective:** Perform comprehensive regression testing, security hardening, and UI QA.
- **Tasks:** Build and execute Postman collection across all endpoints; audit CORS origins, JWT expiry, rate limiting, Mongoose validation, and Razorpay webhook idempotency; verify mobile/tablet/desktop responsiveness and production Vite build.
- **Files to Create:** `docs/postman/FitZone.postman_collection.json` (optional repo test artifact).
- **Dependencies:** Phases 1–9.
- **Expected Output:** Verified, hardened application passing all PRD acceptance criteria.
- **Testing Requirements:** Full end-to-end regression across guest, member, and admin journeys.
- **Completion Criteria:** All checkboxes in `PRD.md` Section 12 verified passing.

### Phase 11: Deployment
- **Objective:** Deploy production frontend, backend, database, and live/staging Razorpay webhooks.
- **Tasks:** Deploy backend (e.g., Render/Railway) with production `.env`; configure MongoDB Atlas network/IP access; deploy frontend (e.g., Vercel) with `VITE_API_BASE_URL` and SPA rewrite rules; register production Razorpay webhook URL (`https://<api-domain>/api/payments/webhook`); run post-deploy smoke test.
- **Files to Create:** `client/vercel.json` (SPA fallback rewrite), deployment notes in `README.md`.
- **Dependencies:** Phase 10.
- **Expected Output:** Live production FitZone web application.
- **Testing Requirements:** Smoke-test public routes, auth, DB plan load, and Razorpay checkout/webhook in deployed environment.
- **Completion Criteria:** Application accessible via HTTPS with active webhook delivery.

---

## 8. Risk Analysis, PRD/UI Conflicts & Improvements

### 8.1 Identified Conflicts Between `PRD.md` and `design-preference/`

| Area | PRD Requirement | Stitch Design (`design-preference/`) | Resolution Plan |
| :--- | :--- | :--- | :--- |
| **Icon Library** | Uses `Lucide React`. | HTML uses Google `Material Symbols Outlined`. | Replace all Material Symbols with equivalent `lucide-react` components (see mapping in Section 3.3). |
| **Forgot Password Link** | Dedicated Forgot/Reset Password flow. | `login_fitzone` links `"Forgot password?"` to `../contact/Contact.html`. | Route `"Forgot password?"` to `/forgot-password` and build `ForgotPasswordPage` + `ResetPasswordPage` using `AuthLayout`. |
| **User Dashboard Profile** | Includes **Profile Management** (edit profile & password). | `user_dashboard_fitzone` has `#profile` sidebar link, **but no profile form section** in the page body. | Build `ProfileSettingsForm` inside `/dashboard/profile` (or tab) matching Stitch's `surface-card` form styling. |
| **User Dashboard Metrics** | Overview, current membership, start/expiry dates, remaining days, renewal, payments, profile. | Shows static *"Workouts This Month"*, *"Current Streak"*, *"Next PT Assessment"*, and *"Member ID: FZ-IND-4082"*—none exist in DB design. | Replace unsupported workout/PT cards with real DB-derived KPIs (e.g., Membership Status, Remaining Days, Total Verified Spend / Payments Count) or add a future phase if attendance tracking is desired. |
| **Admin Plan Management** | Separate **Plan Management**, **Membership Management**, **User Management**, **Payment Management**. | `admin_dashboard_fitzone` merges Users & Memberships into one table and lacks Plan price-editing UI (`#plans` link points to `#plans` anchor which doesn't exist). | Implement dedicated segmented tabs/routes in `AdminDashboardPage` for **Overview**, **Users**, **Memberships**, **Plans** (with `PlanEditModal`), and **Payments**. |
| **Mobile Dashboard Logout** | Logout accessible from dashboard. | Both dashboard sidebars mark the Logout container `hidden lg:block`, hiding Logout on mobile/tablet. | Add a compact Logout icon button in the mobile top bar of `DashboardLayout`. |
| **Status Color Tokens** | PRD §9.3 mentions `#22C55E`, `#F59E0B`, `#EF4444`. | `fitzone_design_system.md` defines `success: #B6FF00`, `warning: #FACC15`, `error: #FF5449`. | Follow `fitzone_design_system.md` tokens (`#B6FF00` / `#243600`, `#FACC15`, `#FF5449`) for exact visual match with Stitch exports. |

### 8.2 Missing Requirements & Technical/Security Risks

1. **Contact Form Backend Endpoint Missing in PRD §8:**
   - *Gap:* `ContactPage` has a 4-field form (`Full Name`, `Phone Number`, `Email Address`, `Message`), but `PRD.md` Section 8 omits a `/api/contact` endpoint.
   - *Improvement:* Add `ContactInquiry` model + `POST /api/contact` with validation and rate limiting.
2. **External Google-Hosted Images (`lh3.googleusercontent.com/aida/...`):**
   - *Risk:* Stitch exported remote Google URLs without a local `assets/` folder; remote URLs may expire or fail to load in production.
   - *Improvement:* Download and commit optimized WebP/JPG images into `client/src/assets/images/` during Phase 2.
3. **Express JSON Middleware vs Razorpay Webhook Signature:**
   - *Risk:* Global `app.use(express.json())` breaks `x-razorpay-signature` HMAC validation if applied before the webhook route.
   - *Improvement:* Register `POST /api/payments/webhook` with `express.raw({ type: 'application/json' })` before `express.json()` in `server/src/app.js`.
4. **Password Reset Email Transport:**
   - *Risk:* Forgot-password requires an email delivery mechanism not yet specified in the stack.
   - *Improvement:* Use `nodemailer` with SMTP credentials via `.env` (and log reset URL safely in `NODE_ENV=development` when SMTP isn't configured).
5. **Concurrent Checkout & Webhook Race Condition:**
   - *Risk:* Razorpay Checkout `handler` and `payment.captured` webhook often arrive milliseconds apart.
   - *Improvement:* Use atomic conditional `findOneAndUpdate` on `Payments` (`status` transitioning from `pending` -> `paid` once) backed by MongoDB unique indexes.
6. **Plan Price Edits While Orders Are Pending:**
   - *Risk:* Admin updates a plan price after a user creates a Razorpay order but before checkout finishes.
   - *Improvement:* Store the quoted `amount` on the `Payments` document at `create-order` time and verify `razorpayOrder.amount` matches the payment record rather than re-reading a newer plan price during verification.
