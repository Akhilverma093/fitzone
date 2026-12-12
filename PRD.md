# Product Requirements Document (PRD): FitZone

**Document Version:** 1.0  
**Project Name:** FitZone  
**Target Repository:** `fitzone3`  
**Status:** Approved for Planning & Design

---

## 1. Executive Summary & Product Overview

### 1.1 Project Description
**FitZone** is a modern, full-stack gym membership management website where prospective and existing gym members can explore gym facilities, services, and trainers, register and log in securely, purchase or renew gym memberships via Razorpay, and manage their subscriptions through a dedicated dashboard. Administrators can oversee registered users, active and expired memberships, configurable membership plans, and payment transactions from a centralized Admin Dashboard.

### 1.2 Product Objectives
- Deliver a high-converting, responsive public marketing site with a premium dark fitness aesthetic.
- Provide frictionless self-service user onboarding, authentication, and subscription purchasing.
- Guarantee payment integrity and prevent duplicate activations through server-side Razorpay order creation, HMAC-SHA256 signature verification, and webhook reconciliation.
- Equip members with real-time visibility into subscription status, remaining days, renewal options, and payment history.
- Empower gym administrators with real-time operational metrics, dynamic plan pricing, and full CRUD/lifecycle management across users, memberships, and payments.

### 1.3 Target Personas
| Persona | Description | Primary Goals |
| :--- | :--- | :--- |
| **Prospective Member (Guest)** | Fitness enthusiast exploring local gym offerings | Browse facilities, trainers, services, and transparent plan pricing; contact the gym; sign up. |
| **Registered Member (`user`)** | Active or past gym subscriber | Purchase/renew plans securely, track remaining membership days, download/view payment history, manage profile. |
| **Gym Administrator (`admin`)** | Gym manager or operations staff | Monitor revenue and membership health, adjust plan pricing in DB, manage user accounts, audit payments and memberships. |

---

## 2. Technology Stack & Tooling

### 2.1 Frontend Stack
- **Framework:** React.js with Vite
- **Styling:** Tailwind CSS
- **Routing:** React Router DOM
- **HTTP Client:** Axios (with request/response interceptors for JWT handling)
- **Icons:** Lucide React
- **Notifications:** React Hot Toast

### 2.2 Backend Stack
- **Runtime:** Node.js
- **Web Framework:** Express.js
- **Database:** MongoDB Atlas
- **ODM:** Mongoose
- **Authentication & Security:** JWT (JSON Web Tokens) Authentication, `bcrypt` for password hashing

### 2.3 Payment Gateway
- **Provider:** Razorpay (Orders API, Checkout modal, Signature Verification, Webhooks)

### 2.4 Development & Collaboration Tools
- **UI/UX Design:** Google Stitch
- **AI-Assisted Coding:** Antigravity
- **Version Control:** Git and GitHub
- **API Testing:** Postman

---

## 3. System Architecture Overview

```text
+-------------------------------------------------------------------+
|                        Client (React + Vite)                      |
|  Public Pages | Auth Views | User Dashboard | Admin Dashboard     |
|  Tailwind CSS | React Router | Axios | Lucide | React Hot Toast   |
+----------------------------------+--------------------------------+
                                   | HTTPS / REST JSON (+ JWT)
                                   v
+----------------------------------+--------------------------------+
|                    Backend API (Node.js + Express)                |
|  Auth Middleware | Role Guard | Input Validation | CORS Policy    |
|  Controllers: Auth | Users | Plans | Memberships | Payments| Admin|
+----------------+---------------------------------+----------------+
                 | Mongoose ODM                    | HTTPS + Secret
                 v                                 v
+----------------+----------------+ +--------------+----------------+
|         MongoDB Atlas           | |           Razorpay            |
|  users | plans | memberships |  | | Orders API | Signature Check  |
|  payments                       | | Webhooks (Server-to-Server)   |
+---------------------------------+ +-------------------------------+
```

---

## 4. Functional Requirements

### 4.1 Public Website
The public website must be accessible without authentication, fully responsive across mobile, tablet, and desktop viewports, and showcase the FitZone brand.

| Requirement ID | Page | Functional Details |
| :--- | :--- | :--- |
| **FR-PUB-01** | **Home** | Hero banner with primary CTA ("Join Now" / "Explore Plans"), facility highlights, featured services preview, membership tiers summary, trainer spotlight, member testimonials, and footer navigation. |
| **FR-PUB-02** | **About** | Gym mission, vision, facility overview (equipment zones, hygiene/safety standards, operating hours), milestones/stats, and CTA to visit or join. |
| **FR-PUB-03** | **Services** | Detailed catalog of gym services (e.g., Strength & Conditioning, HIIT & Cross-Training, Personal Training, Cardio Zone, Nutrition Guidance, Group Classes) with descriptions and visual cards. |
| **FR-PUB-04** | **Trainers** | Roster of certified trainers displaying photo, full name, specialty/certifications, experience, and brief bio. |
| **FR-PUB-05** | **Membership** | Dynamic display of the 3 database-driven membership plans (Monthly, Half-Yearly, Yearly) showing live prices, duration, included benefits, comparison highlights, and "Choose Plan" CTA routing to Checkout (or Login/Register if unauthenticated). |
| **FR-PUB-06** | **Contact** | Gym address, operating hours, phone/email details, interactive/embedded location info, and a validated Contact Inquiry form with toast confirmation feedback. |

### 4.2 User Authentication & Authorization
| Requirement ID | Feature | Functional Details |
| :--- | :--- | :--- |
| **FR-AUTH-01** | **User Registration** | Users register with `name`, `email`, `phone` (optional/validated), and `password`. Duplicate emails are rejected (`409 Conflict`). Default role is `user`. |
| **FR-AUTH-02** | **Password Hashing** | Passwords are hashed using `bcrypt` with a strong salt factor (e.g., 10–12 rounds) prior to database persistence. Plain-text passwords are never stored or logged. |
| **FR-AUTH-03** | **User Login** | Authenticate via `email` and `password`. Upon valid credentials, issue a signed JWT containing user ID and role. Reject inactive/blocked accounts. |
| **FR-AUTH-04** | **JWT Authentication** | Protected backend endpoints verify the `Authorization: Bearer <token>` header (or secure HTTP-only cookie if configured) and attach decoded user context to `req.user`. |
| **FR-AUTH-05** | **Logout** | Clear client-side session/token state, reset Axios auth headers, redirect to login/home, and optionally support token invalidation/logout endpoint acknowledgment. |
| **FR-AUTH-06** | **Forgot / Reset Password** | Users request a password reset via email; backend generates a time-limited, single-use hashed reset token (expiring e.g. in 15–30 minutes) and sends reset instructions. Users submit the token and new password to update credentials securely. |
| **FR-AUTH-07** | **Protected Routes** | Unauthenticated users attempting to access `/dashboard/*` or `/checkout/*` are redirected to `/login` while preserving intended destination. |
| **FR-AUTH-08** | **Role-Based Authorization** | Enforce `user` vs `admin` access at both frontend route guards and backend middleware. Non-admin users accessing `/admin/*` or `/api/admin/*` receive `403 Forbidden`. |

### 4.3 Membership Plans
| Requirement ID | Feature | Functional Details |
| :--- | :--- | :--- |
| **FR-PLAN-01** | **Three Core Plans** | Support three standard plan durations: **Monthly (1 Month / 30 days)**, **Half-Yearly (6 Months / 180 days)**, and **Yearly (12 Months / 365 days)**. |
| **FR-PLAN-02** | **Database-Configurable Pricing** | Plan names, prices (INR), duration in days/months, descriptions, feature lists, and active status (`isActive`) are stored in the `Plans` MongoDB collection—never hardcoded in frontend or payment logic. |
| **FR-PLAN-03** | **Authoritative Price Lookup** | When creating a Razorpay order, the backend fetches the plan price directly from MongoDB using `planId` and ignores any client-submitted amount. |

### 4.4 Razorpay Payment Integration
| Requirement ID | Feature | Functional Details |
| :--- | :--- | :--- |
| **FR-PAY-01** | **Order Creation** | Authenticated user selects a plan; backend validates user and active plan, creates a Razorpay Order (`amount` in paise, `currency: "INR"`, `receipt`), saves a `pending` record in `Payments`, and returns `orderId`, `amount`, `currency`, and public `RAZORPAY_KEY_ID`. |
| **FR-PAY-02** | **Razorpay Checkout** | Frontend opens Razorpay Checkout modal using the backend-issued `orderId` and pre-filled user details (`name`, `email`, `phone`). |
| **FR-PAY-03** | **Signature Verification** | On checkout success, frontend sends `razorpay_order_id`, `razorpay_payment_id`, and `razorpay_signature` to backend. Backend computes HMAC-SHA256 using `RAZORPAY_KEY_SECRET` and performs timing-safe comparison. |
| **FR-PAY-04** | **Razorpay Webhooks** | Expose a dedicated webhook endpoint (`POST /api/payments/webhook`) reading the raw request body and verifying the `x-razorpay-signature` header against `RAZORPAY_WEBHOOK_SECRET` to handle events such as `payment.captured` and `payment.failed`. |
| **FR-PAY-05** | **Post-Verification Activation** | A membership is created or extended **only** after payment verification succeeds (via verify endpoint or verified webhook). Failed/abandoned payments remain `failed` or `pending` and never grant access. |
| **FR-PAY-06** | **Duplicate Payment Prevention** | Enforce idempotency using unique indexes on `razorpayOrderId` and `razorpayPaymentId` plus atomic state transitions (`pending` -> `paid`). If both `/verify` and webhook fire for the same payment, activation executes exactly once. |
| **FR-PAY-07** | **Payment History** | Persist every payment attempt and final outcome with timestamps, amount, currency, method, order/payment IDs, and linked plan/membership references. |

### 4.5 User Dashboard
| Requirement ID | Feature | Functional Details |
| :--- | :--- | :--- |
| **FR-USER-01** | **Dashboard Overview** | Summary view showing greeting, active/expired status badge, quick metrics (days remaining, current plan name, last payment), and quick-action buttons (Renew / Upgrade / Edit Profile). |
| **FR-USER-02** | **Current Membership** | Display active or most recent plan details (`planName`, `status`: `active` / `expired` / `none`, price paid). |
| **FR-USER-03** | **Start & Expiry Dates** | Clearly display formatted `startDate` and `endDate` (expiry date) of the current membership. |
| **FR-USER-04** | **Remaining Membership Days** | Calculate and display remaining days (`max(0, ceil((endDate - now) / 1 day))`) with visual progress indicator or expiry warning when <= 7 days remain. |
| **FR-USER-05** | **Membership Renewal** | Allow users to renew their current plan or select another plan. If an active membership exists, renewal extends `endDate` from the existing `endDate`; if expired or none, `startDate` begins at verification timestamp. |
| **FR-USER-06** | **Payment History** | Paginated/sortable table of user's transactions showing date, plan name, amount, Razorpay Payment/Order ID, and status (`paid`, `failed`, `pending`). |
| **FR-USER-07** | **Profile Management** | Allow users to view and update `name`, `phone`, and change password (requiring current password verification). Email remains read-only or requires verified update workflow. |
| **FR-USER-08** | **Logout** | Accessible logout button in dashboard sidebar/header triggering full session cleanup. |

### 4.6 Admin Dashboard
| Requirement ID | Feature | Functional Details |
| :--- | :--- | :--- |
| **FR-ADMIN-01** | **KPI Overview Cards** | Real-time aggregated metrics: **Total Registered Users**, **Active Memberships**, **Expired Memberships**, and **Total Revenue** (sum of verified `paid` payments). |
| **FR-ADMIN-02** | **User Management** | Search, filter, and paginate users; inspect user details and membership history; activate/deactivate accounts or update user roles (with safeguards preventing self-demotion/self-lockout). |
| **FR-ADMIN-03** | **Membership Management** | List all memberships filtered by status (`active`, `expired`, `cancelled`); manually assign, extend, or cancel a membership when needed for operational support. |
| **FR-ADMIN-04** | **Plan Management** | View and edit the Monthly, Half-Yearly, and Yearly plans—update prices, descriptions, features, and toggle `isActive` status without code deployments. |
| **FR-ADMIN-05** | **Payment Management** | View all payment records across all users with filters by status, date range, and search by order/payment ID or user email; inspect transaction metadata and webhook verification status. |

---

## 5. Non-Functional Requirements

| Category | Requirement |
| :--- | :--- |
| **Performance** | Public pages should load initial content within 2.5 seconds on standard broadband; API endpoints should respond in < 300ms (p95) under normal load; database queries must use appropriate indexes. |
| **Scalability** | Stateless JWT-authenticated REST API compatible with horizontal scaling; MongoDB Atlas connection pooling via Mongoose. |
| **Reliability & Idempotency** | Payment verification and webhook processing must be idempotent and atomic (using MongoDB transactions or conditional atomic updates) so network retries never double-activate memberships. |
| **Responsiveness** | Mobile-first responsive layouts supporting viewports from `320px` (mobile) to `1440px+` (desktop) using Tailwind CSS breakpoints. |
| **Availability** | Graceful error states, React Hot Toast user feedback on network/API failures, and centralized Express error-handling middleware returning structured JSON errors. |
| **Maintainability** | Modular folder architecture separating routes, controllers, services, models, middlewares, and reusable React UI components. |
| **Accessibility** | Semantic HTML landmarks, keyboard-navigable forms and modals, sufficient contrast ratios (bright white `#FFFFFF` and neon lime `#B6FF00` on `#080808` / `#1B1B1B`), and `aria-label` attributes on icon buttons. |

---

## 6. Core User Flows

### 6.1 Visitor Registration & Membership Purchase Flow
1. Visitor lands on **Home** or **Membership** page and reviews the 3 DB-fetched plans (Monthly, Half-Yearly, Yearly).
2. Visitor clicks **"Choose Plan"** -> redirected to `/register` (or `/login` if already registered) with selected `planId` preserved in navigation state/query.
3. User completes registration (`name`, `email`, `phone`, `password`) -> backend hashes password with `bcrypt`, saves user, returns JWT.
4. User is redirected to Checkout confirmation -> clicks **"Proceed to Pay"**.
5. Frontend calls `POST /api/payments/create-order` with `{ planId }`.
6. Backend looks up authoritative price from `Plans`, calls Razorpay Orders API, creates a `pending` `Payments` record, and returns `{ orderId, amount, currency, keyId }`.
7. Frontend launches Razorpay Checkout modal.
8. User completes payment -> Razorpay returns `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`.
9. Frontend calls `POST /api/payments/verify` -> backend verifies HMAC signature, atomically marks payment `paid`, and creates/activates the `Memberships` record (`startDate`, `endDate`, `status: 'active'`).
10. Frontend displays success toast via React Hot Toast and navigates to **User Dashboard** showing active membership and remaining days.

### 6.2 Returning User Login & Renewal Flow
1. Member visits `/login` and submits credentials -> backend verifies `bcrypt` hash and returns JWT.
2. Member opens **User Dashboard** -> views current membership, expiry date, and remaining days.
3. Member clicks **"Renew Membership"** (or chooses an upgrade plan).
4. Payment flow runs via Razorpay (`create-order` -> Checkout -> `verify`).
5. Backend checks existing membership:
   - If `active` and `endDate > now`: new `endDate = existing.endDate + plan.durationDays` (or creates queued/extended period without losing remaining paid days).
   - If `expired` or none: `startDate = now`, `endDate = now + plan.durationDays`.
6. Dashboard refreshes immediately with updated `endDate` and `remainingDays`.

### 6.3 Webhook Reconciliation Flow (Dropped Client Callback)
1. User completes payment in Razorpay Checkout, but browser closes or network drops before `POST /api/payments/verify` completes.
2. Razorpay sends `payment.captured` webhook to `POST /api/payments/webhook`.
3. Backend verifies `x-razorpay-signature` against raw payload using `RAZORPAY_WEBHOOK_SECRET`.
4. Backend checks `Payments` record for `razorpayOrderId`.
5. If status is still `pending`, backend atomically updates status to `paid`, stores `razorpayPaymentId`, marks `verifiedVia: 'webhook'`, and activates the membership.
6. If already `paid` (already handled by `/verify`), backend returns `200 OK` immediately without duplicating activation.

### 6.4 Forgot & Reset Password Flow
1. User clicks **"Forgot Password"** on `/login` and submits their email.
2. Backend checks if user exists; if found, generates a random crypto token, stores its SHA-256 hash and expiry (`now + 15m`) on the `Users` document, and dispatches reset link (returning a generic success message regardless of email existence to prevent user enumeration).
3. User opens reset link `/reset-password/:token` and enters a new password.
4. Backend validates token hash & expiration, hashes new password with `bcrypt`, clears reset token fields, and confirms success.

### 6.5 Admin Plan Price Update & Monitoring Flow
1. Admin logs in -> redirected to `/admin` (Admin Dashboard).
2. Admin inspects KPI cards (Total Users, Active Memberships, Expired Memberships, Total Revenue).
3. Admin navigates to **Plan Management**, updates the Half-Yearly plan price in the UI, and saves (`PATCH /api/admin/plans/:id`).
4. Subsequent visitors on `/membership` and new Razorpay orders immediately reflect the updated MongoDB price.

---

## 7. Database Design (MongoDB Atlas + Mongoose)

### 7.1 Entity Relationship Summary
- **Users (1) <---> (Many) Memberships**: A user can have multiple membership records over time (historical/renewals), or one current active membership at a time.
- **Plans (1) <---> (Many) Memberships**: Each membership references the plan purchased.
- **Users (1) <---> (Many) Payments**: Every payment belongs to a user.
- **Plans (1) <---> (Many) Payments**: Every payment records which plan was ordered.
- **Payments (1) <---> (0..1) Memberships**: A verified payment activates or extends a specific membership record.

### 7.2 Collection Schemas

#### 7.2.1 `users` Collection
| Field | Type | Constraints / Indexes | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary Key | Unique user identifier |
| `name` | `String` | Required, trimmed, min 2 chars | Full name of the user |
| `email` | `String` | Required, unique, lowercase, indexed | User email address for login |
| `phone` | `String` | Optional/Recommended, trimmed | Contact phone number |
| `passwordHash` | `String` | Required, `select: false` | `bcrypt` hashed password |
| `role` | `String` | Enum: `['user', 'admin']`, default `'user'` | Authorization role |
| `isActive` | `Boolean` | Default `true` | Allows admin to suspend/reactivate user |
| `resetPasswordToken` | `String` | Nullable, `select: false` | Hashed single-use password reset token |
| `resetPasswordExpires` | `Date` | Nullable, `select: false` | Expiration timestamp for reset token |
| `createdAt` | `Date` | Auto-generated (`timestamps: true`) | Registration timestamp |
| `updatedAt` | `Date` | Auto-generated (`timestamps: true`) | Last profile update timestamp |

#### 7.2.2 `plans` Collection
| Field | Type | Constraints / Indexes | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary Key | Unique plan identifier |
| `name` | `String` | Required, unique (e.g., `Monthly`, `Half-Yearly`, `Yearly`) | Display title of plan |
| `slug` | `String` | Required, unique, enum: `['monthly', 'half-yearly', 'yearly']` | Machine-readable identifier |
| `description` | `String` | Required | Summary of plan benefits |
| `price` | `Number` | Required, min `0` | Price in INR (rupees; converted to paise `* 100` for Razorpay) |
| `currency` | `String` | Default `'INR'` | Currency code |
| `durationMonths` | `Number` | Required, enum: `[1, 6, 12]` | Nominal duration in months |
| `durationDays` | `Number` | Required (e.g., `30`, `180`, `365`) | Exact days added on activation |
| `features` | `[String]` | Default `[]` | List of included perks displayed on cards |
| `isPopular` | `Boolean` | Default `false` | Highlights recommended tier in UI |
| `isActive` | `Boolean` | Default `true`, indexed | Controls visibility/purchasability |
| `createdAt` | `Date` | Auto-generated | Creation timestamp |
| `updatedAt` | `Date` | Auto-generated | Last price/details update timestamp |

#### 7.2.3 `memberships` Collection
| Field | Type | Constraints / Indexes | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary Key | Unique membership identifier |
| `userId` | `ObjectId` | Ref: `'User'`, Required, indexed | Owner of the membership |
| `planId` | `ObjectId` | Ref: `'Plan'`, Required | Purchased membership plan |
| `paymentId` | `ObjectId` | Ref: `'Payment'`, Nullable (nullable for admin manual grant) | Originating verified payment |
| `startDate` | `Date` | Required | Membership start timestamp |
| `endDate` | `Date` | Required, indexed | Membership expiry timestamp |
| `status` | `String` | Enum: `['active', 'expired', 'cancelled']`, default `'active'`, indexed | Current lifecycle state |
| `autoDerivedExpiry` | `Boolean` | Default `true` | Indicates expiry computed from plan duration |
| `notes` | `String` | Optional | Admin notes for manual extensions/cancellations |
| `createdAt` | `Date` | Auto-generated | Creation timestamp |
| `updatedAt` | `Date` | Auto-generated | Last modification timestamp |

> **Note on Expiration Accuracy:** Query logic and dashboard calculations must treat a membership as expired whenever `status === 'expired'` OR `endDate <= new Date()`, and a scheduled/lazy status sync can transition overdue `active` records to `expired` so Admin KPIs remain accurate.

#### 7.2.4 `payments` Collection
| Field | Type | Constraints / Indexes | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary Key | Unique payment record ID |
| `userId` | `ObjectId` | Ref: `'User'`, Required, indexed | Paying user |
| `planId` | `ObjectId` | Ref: `'Plan'`, Required | Target plan being purchased |
| `membershipId` | `ObjectId` | Ref: `'Membership'`, Nullable | Activated/extended membership reference |
| `razorpayOrderId` | `String` | Required, unique, indexed | Razorpay order ID (`order_...`) |
| `razorpayPaymentId` | `String` | Unique, sparse (`sparse: true`), nullable | Razorpay payment ID (`pay_...`) once paid |
| `razorpaySignature` | `String` | Nullable, `select: false` | Verified Razorpay signature |
| `amount` | `Number` | Required, min `0` | Authoritative amount in INR (or smallest unit consistently; store `amountInr` / `amountPaise` explicitly) |
| `currency` | `String` | Default `'INR'` | Payment currency |
| `status` | `String` | Enum: `['pending', 'paid', 'failed', 'refunded']`, default `'pending'`, indexed | Transaction state |
| `verifiedVia` | `String` | Enum: `['checkout', 'webhook', null]`, default `null` | Source that finalized verification |
| `paymentMethod` | `String` | Optional (e.g., `'upi'`, `'card'`, `'netbanking'`) | Captured from Razorpay webhook/fetch |
| `failureReason` | `String` | Optional | Error description if payment failed |
| `paidAt` | `Date` | Nullable | Timestamp when payment was verified |
| `createdAt` | `Date` | Auto-generated | Order creation timestamp |
| `updatedAt` | `Date` | Auto-generated | Last update timestamp |

---

## 8. Backend API Design (REST Endpoints)

**Base URL:** `/api/v1` (or `/api`)  
**Standard Error Format:**
```json
{
  "success": false,
  "message": "Human-readable error description",
  "errors": []
}
```

### 8.1 Authentication Endpoints (`/api/auth`)
| Method | Endpoint | Access | Request Body / Params | Response / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | `{ name, email, phone, password }` | `201 Created`: `{ user, token }`. Validates fields, hashes password with `bcrypt`. |
| `POST` | `/api/auth/login` | Public | `{ email, password }` | `200 OK`: `{ user, token }`. Rejects invalid creds (`401`) or inactive user (`403`). |
| `POST` | `/api/auth/logout` | Private | None | `200 OK`: Confirms logout for client state cleanup. |
| `GET` | `/api/auth/me` | Private | Header: `Bearer <token>` | `200 OK`: Returns current authenticated user profile (without `passwordHash`). |
| `POST` | `/api/auth/forgot-password` | Public | `{ email }` | `200 OK`: Generates hashed reset token, dispatches reset flow. |
| `POST` | `/api/auth/reset-password/:token` | Public | `{ password }` | `200 OK`: Verifies token & expiry, updates hashed password. |

### 8.2 User Profile Endpoints (`/api/users`)
| Method | Endpoint | Access | Request Body / Params | Response / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/users/profile` | Private (`user`, `admin`) | None | `200 OK`: Returns user profile details. |
| `PUT` | `/api/users/profile` | Private (`user`, `admin`) | `{ name, phone }` | `200 OK`: Updates allowed profile fields only (blocks role escalation). |
| `PUT` | `/api/users/change-password` | Private (`user`, `admin`) | `{ currentPassword, newPassword }` | `200 OK`: Verifies `currentPassword` via `bcrypt`, updates to `newPassword`. |

### 8.3 Membership Plans Endpoints (`/api/plans`)
| Method | Endpoint | Access | Request Body / Params | Response / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/plans` | Public | Query: `?activeOnly=true` | `200 OK`: Lists plans (`Monthly`, `Half-Yearly`, `Yearly`) sorted by duration. |
| `GET` | `/api/plans/:id` | Public | Param: `id` | `200 OK`: Returns single plan details (`404` if not found). |

### 8.4 Membership Management Endpoints (`/api/memberships`)
| Method | Endpoint | Access | Request Body / Params | Response / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/memberships/my-current` | Private | None | `200 OK`: Returns user's current/latest membership, `startDate`, `endDate`, `status`, and computed `remainingDays`. |
| `GET` | `/api/memberships/my-history` | Private | Query: `?page=1&limit=10` | `200 OK`: Returns paginated membership history for logged-in user. |

### 8.5 Razorpay Payment Endpoints (`/api/payments`)
| Method | Endpoint | Access | Request Body / Params | Response / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/payments/create-order` | Private | `{ planId }` | `201 Created`: Fetches plan price from DB, creates Razorpay order, stores `pending` payment, returns `{ orderId, amount, currency, keyId, plan }`. |
| `POST` | `/api/payments/verify` | Private | `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }` | `200 OK`: Verifies HMAC-SHA256 signature, atomically marks payment `paid`, activates/extends membership, returns `{ payment, membership }`. Idempotent on duplicate calls. |
| `POST` | `/api/payments/webhook` | Public (Razorpay Signature Verified) | Raw JSON body + `x-razorpay-signature` header | `200 OK`: Verifies webhook signature using `RAZORPAY_WEBHOOK_SECRET`; handles `payment.captured` (idempotent activation) & `payment.failed`. |
| `GET` | `/api/payments/my-history` | Private | Query: `?page=1&limit=10` | `200 OK`: Returns authenticated user's payment history with populated plan info. |

### 8.6 Admin Operations Endpoints (`/api/admin`)
All `/api/admin/*` endpoints require valid JWT **and** `role === 'admin'`.

| Method | Endpoint | Access | Request Body / Params | Response / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/stats` | Admin | None | `200 OK`: Returns `{ totalUsers, activeMemberships, expiredMemberships, totalRevenue, recentPayments }`. |
| `GET` | `/api/admin/users` | Admin | Query: `?search=&role=&isActive=&page=&limit=` | `200 OK`: Paginated list of users. |
| `GET` | `/api/admin/users/:id` | Admin | Param: `id` | `200 OK`: User details + memberships + payment history. |
| `PATCH` | `/api/admin/users/:id` | Admin | `{ isActive, role, name, phone }` | `200 OK`: Updates user status/role (prevents admin from deactivating/demoting self). |
| `DELETE` | `/api/admin/users/:id` | Admin | Param: `id` | `200 OK`: Soft-deletes/deactivates or removes test user safely. |
| `GET` | `/api/admin/memberships` | Admin | Query: `?status=&search=&page=&limit=` | `200 OK`: Paginated list of all memberships with user & plan populated. |
| `POST` | `/api/admin/memberships` | Admin | `{ userId, planId, startDate, notes }` | `201 Created`: Manually creates/grants membership for offline/admin support. |
| `PATCH` | `/api/admin/memberships/:id` | Admin | `{ status, endDate, notes }` | `200 OK`: Extend expiry or cancel/reactivate membership. |
| `GET` | `/api/admin/plans` | Admin | None | `200 OK`: Lists all plans including inactive ones. |
| `POST` | `/api/admin/plans` | Admin | `{ name, slug, price, durationMonths, durationDays, description, features, isPopular, isActive }` | `201 Created`: Creates a plan (if seeding/extending). |
| `PATCH` | `/api/admin/plans/:id` | Admin | `{ price, description, features, isPopular, isActive }` | `200 OK`: Updates plan pricing and metadata in MongoDB. |
| `GET` | `/api/admin/payments` | Admin | Query: `?status=&from=&to=&search=&page=&limit=` | `200 OK`: Paginated list of all payments + total filtered sum. |

---

## 9. UI/UX Design System

### 9.1 Color Palette
| Token | Hex Code | Usage |
| :--- | :--- | :--- |
| **Primary Background** | `#080808` | Main page canvas, global body background |
| **Secondary Background** | `#151515` | Alternating sections, sidebar navigation, modal backdrops/containers |
| **Card Background** | `#1B1B1B` | Pricing cards, trainer cards, dashboard KPI tiles, data tables |
| **Primary Accent** | `#B6FF00` | Primary CTAs, active nav states, badges, key stats, focus rings, highlight borders |
| **Primary Text** | `#FFFFFF` | Headings, primary copy, active values |
| **Secondary Text** | `#A0A0A0` | Subtitles, metadata, table headers, placeholders, muted captions |

> **Supporting Semantic Colors (UI Status Feedback):**  
> - Success: `#22C55E` (Active membership / Paid)  
> - Warning: `#F59E0B` (Expiring soon / Pending)  
> - Danger: `#EF4444` (Expired / Failed payment / Destructive action)

### 9.2 Typography
- **Headings:** `Bebas Neue` — uppercase or bold display styling with tight-to-wide kinetic tracking for section titles, hero headlines, plan names, and KPI figures.
- **Body & UI Controls:** `Inter` — clean, highly legible sans-serif for paragraphs, navigation links, form inputs, tables, and buttons.

### 9.3 Design Direction & Layout Principles
- **Aesthetic:** Premium dark gym aesthetic pairing deep obsidian surfaces (`#080808`, `#151515`, `#1B1B1B`) with high-energy neon lime green (`#B6FF00`) accents and dark-on-lime primary buttons (`#080808` text on `#B6FF00` fill).
- **Imagery:** High-contrast, moody, professional fitness photography with subtle dark gradient overlays so `#FFFFFF` text remains crisp and readable.
- **Components & Micro-interactions:**
  - Crisp `1px` subtle borders (`#2A2A2A`) on cards transitioning to `#B6FF00` on hover/selection.
  - Consistent Lucide React iconography (`18px`–`24px`) for dashboard nav, status pills, and feature checkmarks.
  - Non-intrusive dark-themed React Hot Toast notifications styled with `#1B1B1B` background, `#FFFFFF` text, and `#B6FF00` accent icons.
- **Responsiveness:** Sticky top navbar collapsing into a mobile drawer on `< 768px`; dashboard sidebar collapsing into a responsive drawer on tablet/mobile; horizontal scroll wrappers for admin/payment tables on small screens.

---

## 10. Security Requirements

1. **Password Security:** Never store, log, or return plain-text passwords. Hash all passwords with `bcrypt` (`saltRounds >= 10`) and exclude `passwordHash` from Mongoose default queries (`select: false`).
2. **Environment Variable Management:** Store all sensitive secrets (`MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CLIENT_URL`, email SMTP credentials) in server `.env` files excluded via `.gitignore`.
3. **Key Isolation:** Never expose `RAZORPAY_KEY_SECRET` or `RAZORPAY_WEBHOOK_SECRET` in frontend code, Vite `VITE_*` env vars, or API responses. Only `RAZORPAY_KEY_ID` (public key) may be sent to the frontend.
4. **Input Validation & Sanitization:** Validate and sanitize all request bodies, query params, and route ObjectIds (e.g., rejecting malformed Mongo ObjectIds, validating email format, password strength, and allowed fields to prevent mass-assignment attacks).
5. **Route Protection:** Enforce JWT verification middleware on all private endpoints (`/api/users/*`, `/api/memberships/*`, `/api/payments/*` except `/webhook`, `/api/admin/*`) and mirror protections with React Router guards on frontend private/admin routes.
6. **Role-Based Authorization (RBAC):** Implement dedicated `requireRole('admin')` middleware for all `/api/admin/*` routes. Never trust role values sent from the client during registration or profile updates.
7. **Server-Side Payment Verification:** Always fetch authoritative plan prices from MongoDB when creating orders, verify Razorpay signatures server-side using `crypto.createHmac('sha256', RAZORPAY_KEY_SECRET)` + `crypto.timingSafeEqual`, and verify webhook signatures against the raw request buffer.
8. **Duplicate Activation Prevention:** Enforce unique DB constraints (`razorpayOrderId`, `razorpayPaymentId`) and atomic conditional updates (`findOneAndUpdate({ razorpayOrderId, status: 'pending' }, { $set: { status: 'paid' } })`) so concurrent `/verify` and `/webhook` calls cannot activate or extend a membership twice.
9. **CORS Configuration:** Configure Express `cors` with an explicit allowlist matching the configured `CLIENT_URL` (avoiding wildcard `*` origins alongside credentials), and enforce standard security headers (e.g., `helmet`) and rate limiting on auth/payment endpoints.

---

## 11. Development Phases & Milestones

| Phase | Phase Name | Key Activities & Deliverables | Milestone / Exit Criteria |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **Project Planning and Architecture** | Finalize PRD, define repo branching strategy (Git/GitHub), design MongoDB schemas, API contracts, and environment template (`.env.example`). | **M1:** Approved PRD, finalized DB schema & API spec, initialized Git repository. |
| **Phase 2** | **Google Stitch UI Design** | Design high-fidelity mockups in Google Stitch for all 6 public pages, Auth screens, Checkout modal state, User Dashboard, and Admin Dashboard applying the `#080808` / `#B6FF00` design system and `Bebas Neue` + `Inter` typography. | **M2:** Complete Google Stitch UI design system & responsive page frames reviewed. |
| **Phase 3** | **Frontend Project Setup** | Initialize React + Vite project, configure Tailwind CSS theme tokens (colors & Google Fonts), install React Router DOM, Axios, Lucide React, and React Hot Toast, and scaffold folder structure. | **M3:** Running Vite dev server with configured design tokens, base layout, and routing skeleton. |
| **Phase 4** | **Frontend Development** | Build public pages (Home, About, Services, Trainers, Membership, Contact), shared Navbar/Footer, Auth UI pages, and Axios API service layer. | **M4:** All 6 public pages responsive and matching Google Stitch designs; Auth UI functional against mock/API endpoints. |
| **Phase 5** | **Backend Setup** | Initialize Node.js + Express.js server, configure structured error handling, CORS policy, input validation middleware, and health-check route. | **M5:** Express server boots cleanly with middleware pipeline and Postman collection initialized. |
| **Phase 6** | **MongoDB Atlas Integration** | Provision MongoDB Atlas cluster, connect via Mongoose, define `User`, `Plan`, `Membership`, and `Payment` schemas with indexes, and create seed script for the 3 membership plans + initial admin account. | **M6:** Connected MongoDB Atlas instance with verified schemas and seeded Monthly/Half-Yearly/Yearly plans. |
| **Phase 7** | **Authentication Implementation** | Implement register, login, `bcrypt` hashing, JWT issuance/verification, logout, forgot/reset password flow, protected routes, and RBAC middleware; integrate frontend Auth Context & route guards. | **M7:** End-to-end authentication and role protection verified via Postman and browser flows. |
| **Phase 8** | **Membership Management** | Implement `/api/plans` and `/api/memberships` endpoints, connect Membership public page to live DB pricing, and implement remaining-days calculation and renewal extension rules. | **M8:** Public Membership page renders DB prices; membership lifecycle & renewal rules unit/API tested. |
| **Phase 9** | **Razorpay Integration** | Implement backend order creation, frontend Razorpay Checkout modal, HMAC signature verification endpoint, raw-body webhook handler, duplicate payment guards, and payment history persistence. | **M9:** Successful test-mode end-to-end Razorpay payments, signature checks, and webhook idempotency verified. |
| **Phase 10** | **User Dashboard** | Build User Dashboard overview, current membership card (start/expiry/remaining days), renewal checkout trigger, payment history table, profile management, and logout. | **M10:** Members can view live subscription metrics, renew plans, update profiles, and view payment history. |
| **Phase 11** | **Admin Dashboard** | Build Admin Dashboard KPI overview (users, active/expired memberships, total revenue) and CRUD/management views for Users, Memberships, Plans (price updates), and Payments. | **M11:** Admin operations fully functional and protected by `admin` RBAC; dynamic plan price changes reflected immediately. |
| **Phase 12** | **Testing and Deployment** | Execute full Postman API regression suite, frontend responsiveness & cross-browser QA, security audit (CORS, env secrets, Razorpay edge cases), deploy frontend & backend, and configure production Razorpay webhook URL. | **M12:** All acceptance criteria passing in staging/production; FitZone live and verified. |

---

## 12. Acceptance Criteria

### 12.1 Public Website & Design System
- [ ] All 6 public pages (`Home`, `About`, `Services`, `Trainers`, `Membership`, `Contact`) render cleanly without console errors across mobile, tablet, and desktop viewports.
- [ ] UI strictly adheres to `#080808` primary background, `#151515` secondary background, `#1B1B1B` card background, `#B6FF00` accent, `#FFFFFF` primary text, `#A0A0A0` secondary text, `Bebas Neue` headings, and `Inter` body text.
- [ ] The Membership page dynamically displays the Monthly (1 Month), Half-Yearly (6 Months), and Yearly (12 Months) plan prices fetched from MongoDB.

### 12.2 Authentication & Security
- [ ] Passwords are stored exclusively as `bcrypt` hashes and never returned in any API response.
- [ ] Users can register, log in, log out, and complete forgot/reset password flows with appropriate React Hot Toast feedback.
- [ ] Unauthenticated requests to private routes and non-admin requests to `/api/admin/*` or `/admin/*` are blocked (`401`/`403` on API, redirect on UI).
- [ ] No Razorpay secret keys exist in frontend source code or client environment bundles; CORS restricts origins to the configured frontend URL.

### 12.3 Razorpay Payments & Membership Lifecycle
- [ ] Creating a Razorpay order always reads the authoritative plan price from MongoDB.
- [ ] Tampering with `razorpay_signature` fails verification (`400`) and does **not** activate any membership.
- [ ] Valid payment verification (via `/verify` or `/webhook`) activates a new membership or extends an existing active membership from its current expiry date.
- [ ] Replaying the same `/verify` payload or triggering both `/verify` and `payment.captured` webhook processes the payment and activates/extends the membership **only once**.

### 12.4 User & Admin Dashboards
- [ ] User Dashboard accurately displays current membership status, start date, expiry date, remaining days, renewal button, payment history, profile editor, and logout.
- [ ] Admin Dashboard accurately displays total registered users, active memberships, expired memberships, and total verified revenue.
- [ ] Admin can manage users, memberships, plans (updating prices stored in MongoDB), and inspect all payment transactions.
