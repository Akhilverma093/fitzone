# FitZone — Gym Membership Management Platform

FitZone is a modern full-stack gym membership management website where prospective and active members can explore club facilities, services, and trainers, register and log in securely, purchase or renew gym memberships via Razorpay, and manage their subscriptions. Administrators can oversee registered users, active/expired memberships, database-configurable plans, and payment transactions from a dedicated Admin Console.

---

## Technology Stack

### Frontend
- **React.js** (with **Vite**)
- **Tailwind CSS** (custom dark athletic design system: `#080808` / `#151515` / `#1B1B1B` surfaces, `#B6FF00` neon lime accent, `Bebas Neue` headings, `Inter` body)
- **React Router DOM**
- **Axios**
- **Lucide React**
- **React Hot Toast**

### Backend
- **Node.js** & **Express.js**
- **MongoDB Atlas** & **Mongoose**
- **JWT Authentication** & **bcrypt**

### Payment Gateway
- **Razorpay** (Orders API, Checkout modal, HMAC-SHA256 signature verification, and webhook reconciliation)

---

## Project Structure

```text
FITZONE3/
├── client/                  # React + Vite frontend application
│   └── .env.example         # Frontend environment variable template
├── server/                  # Node.js + Express backend API
│   └── .env.example         # Backend environment variable template
├── design-preference/       # Google Stitch exported UI/UX references
├── PRD.md                   # Product Requirements Document
├── IMPLEMENTATION_PLAN.md   # Architecture & phased implementation blueprint
├── .gitignore               # Git ignore rules (dependencies, .env, build outputs)
└── README.md                # Project documentation
```

---

## Development Roadmap

1. **Phase 1: Project Initialization** — Repository setup, folder structure, `.gitignore`, `.env.example` templates, and `README.md`.
2. **Phase 2: Frontend Foundation** — Vite + React + Tailwind design tokens, layouts, routing skeleton, and shared UI components.
3. **Phase 3: Public Website Pages** — `Home`, `About`, `Services`, `Trainers`, `Membership`, and `Contact` pages.
4. **Phase 4: Authentication UI & Backend** — Express security pipeline, JWT/`bcrypt`, RBAC, login/register/forgot-reset password flows.
5. **Phase 5: MongoDB Integration** — Mongoose schemas (`Users`, `Plans`, `Memberships`, `Payments`), indexes, and seed scripts.
6. **Phase 6: Membership Management** — DB-driven plan pricing, active/expired tracking, remaining days, and renewal extension rules.
7. **Phase 7: Razorpay Integration** — Order creation, Checkout integration, HMAC signature verification, webhooks, and duplicate payment prevention.
8. **Phase 8: User Dashboard** — Subscription overview, renewal workflow, payment history, profile management, and logout.
9. **Phase 9: Admin Dashboard** — KPI cards, User Management, Membership Management, Plan Management, and Payment Management.
10. **Phase 10: Testing & Security** — Postman API regression testing, payment edge-case verification, and security/responsive QA.
11. **Phase 11: Deployment** — Production hosting setup, MongoDB Atlas configuration, and live Razorpay webhook integration.

---

## Setup Instructions

### 1. Clone the repository
```bash
git clone <repository-url>
cd fitzone3
```

### 2. Frontend Setup (`client/`)
1. Navigate to the frontend directory:
   ```bash
   cd client
   ```
2. Create a local environment file from the template:
   ```bash
   cp .env.example .env
   ```
   Update `VITE_API_URL` (default: `http://localhost:5000/api`) and `VITE_RAZORPAY_KEY_ID` as needed.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Start the Vite development server:
   ```bash
   npm run dev
   ```
   The frontend runs at `http://localhost:5173`.
5. Build for production:
   ```bash
   npm run build
   ```

### 3. Backend Setup (`server/`)
1. Navigate to the backend directory:
   ```bash
   cd server
   ```
2. Create a local environment file from the template:
   ```bash
   cp .env.example .env
   ```
   Configure `MONGODB_URI` (MongoDB Atlas connection string), `JWT_SECRET`, `CLIENT_URL` (`http://localhost:5173`), and optional `ADMIN_EMAIL` / `ADMIN_PASSWORD` for initial admin seeding.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Seed default membership plans and initial admin account (optional):
   ```bash
   npm run seed
   ```
5. Start the Express API server:
   ```bash
   npm run dev
   ```
   The API runs at `http://localhost:5000` (health check: `GET /api/health`).

---

## Configuration Reference (M0 Leases & Payment Recovery)

FitZone uses single-document atomic leases and scheduled forward recovery so authentication, memberships, plan deletion, and Razorpay settlement work safely on MongoDB Atlas M0 without multi-document transactions. All variables below are optional in `server/.env` and fall back to safe defaults:

| Variable | Default | Description |
|---|---|---|
| `PAYMENT_RECOVERY_INTERVAL_MS` | `90000` | Periodic sweep interval for recovering paid payments missing linked memberships (clamped to `60000`–`120000` ms). |
| `MEMBERSHIP_LOCK_LEASE_MS` | `15000` | Lease TTL (ms) on the `User` document for serializing membership grants, updates, and payment settlement. |
| `MEMBERSHIP_LOCK_WAIT_MS` | `5000` | Maximum wait time (ms) before contending membership requests fail with a retryable conflict. |
| `PLAN_DELETE_LOCK_LEASE_MS` | `15000` | Lease TTL (ms) for plan freeze-then-delete reference checks. |
| `RESERVATION_LEASE_MS` | `45000` | Lease TTL (ms) for in-flight Razorpay order reservations. |
| `LEASE_HEARTBEAT_INTERVAL_MS` | `15000` | Renewal heartbeat interval (ms) while awaiting Razorpay order creation. |
| `RAZORPAY_REQUEST_TIMEOUT_MS` | `15000` | Server-side timeout (ms) for Razorpay API requests. |

To preflight or verify database indexes safely before deployment, run `npm run migrate:m0 -- --dry-run` (or `npm run migrate:m0` to apply) inside `server/`.
