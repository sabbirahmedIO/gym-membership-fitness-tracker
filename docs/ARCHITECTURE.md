# PULSE — Technology Stack, Architecture and Database Schema

Live app: https://gym-membership-fitness-tracker.vercel.app
API: https://gym-membership-fitness-tracker.onrender.com

## 1. Technology stack

| Layer | Technology | Why it was chosen |
|---|---|---|
| Frontend | React 18 + Vite, React Router 6, Axios, Recharts | Fast dev server, client-side routing for Member/Admin areas, charts for progress |
| Backend | Node.js + Express 4 (REST API) | Same language (JavaScript) end to end, simple middleware model for auth |
| Database | MongoDB Atlas + Mongoose 8 | Flexible documents for workouts and plans, free hosted cluster |
| Authentication | JSON Web Tokens (jsonwebtoken) + bcryptjs | Stateless login, passwords stored only as bcrypt hashes |
| Payments | Stripe Checkout (test mode) | Hosted card page, so card numbers never touch our server |
| Hosting | Vercel (frontend), Render (backend), MongoDB Atlas (database) | Free tiers, deploy on every push to `main` |

## 2. Architecture

```mermaid
flowchart LR
    U[Member / Admin browser] -->|HTTPS| FE[React SPA on Vercel]
    FE -->|REST + JWT Bearer token| API[Express API on Render]
    API -->|Mongoose| DB[(MongoDB Atlas)]
    FE -->|redirect to pay| ST[Stripe Checkout - test mode]
    ST -->|redirect back with session_id| FE
    ST -.->|webhook: checkout.session.completed| API
    API -->|verify session| ST
```

Request pipeline inside the API:

```mermaid
flowchart LR
    R[Request] --> C[CORS] --> J[JSON parser] --> P{protect: valid JWT?}
    P -- no --> E401[401]
    P -- yes --> A{adminOnly route?}
    A -- yes, role is not admin --> E403[403]
    A -- ok --> H[Controller] --> M[(MongoDB)]
```

Project folders:

```
backend/   config/ (db)  controllers/  middleware/ (auth, errors)  models/  routes/  seed.js  server.js
frontend/  src/api/ (axios + JWT interceptor)  src/context/ (Auth, Theme)  src/components/  src/pages/
docs/      this document
```

## 3. Modules (TRACK / MEASURE / MANAGE)

| Module | Features | Main files |
|---|---|---|
| TRACK | Log workouts, workout history, 7-day activity chart, workout streak | `Workout` model, `workoutController`, `WorkoutTracker.jsx`, `WorkoutHistory.jsx`, `Dashboard.jsx` |
| MEASURE | BMI calculator (height/weight prefilled from the profile), profile body metrics | `BMICalculator.jsx`, `Profile.jsx`, `User` model |
| MANAGE | Membership plans, Stripe payments, invoices and renewals, admin member management and revenue | `Membership`, `Invoice`, `Payment` models, `billingController`, `adminController`, `MembershipPlans.jsx`, `Invoices.jsx`, `MemberManagement.jsx` |

Note on "progress": there is no separate progress collection. Progress is derived from the `workouts` collection (duration, calories, streak) and the member's `height`/`weight` for BMI, which is calculated in the browser.

## 4. Roles and access control (RBAC)

Two roles exist: `member` (default) and `admin`. The JWT contains only the user id; the role is read from the database on every request by the `protect` middleware, so changing a role takes effect immediately. `adminOnly` then checks `req.user.role === 'admin'`.

| Capability | Public | Member | Admin |
|---|---|---|---|
| View membership plans | yes | yes | yes |
| Register / log in | yes | yes | yes |
| Own profile, workouts, BMI | no | yes | yes |
| Pay for / renew a plan, view own invoices | no | yes | yes |
| Create / edit / delete plans | no | no | yes |
| Dashboard stats, manage members | no | no | yes |
| View all invoices and total revenue | no | no | yes |

On the frontend, `PrivateRoute` redirects visitors without a token to `/login`, and `AdminRoute` sends non-admins to `/dashboard`. These only improve the user experience; the real protection is the server-side middleware.

## 5. Database schema (MongoDB collections)

```mermaid
erDiagram
    USER ||--o{ WORKOUT : logs
    USER }o--o| MEMBERSHIP : "currently on"
    USER ||--o{ INVOICE : receives
    MEMBERSHIP ||--o{ INVOICE : "billed for"
    INVOICE ||--o| PAYMENT : "settled by"
    USER ||--o{ PAYMENT : makes

    USER {
        ObjectId _id PK
        string name
        string email UK
        string password "bcrypt hash, select false"
        string role "member | admin"
        number age
        string gender
        string phone
        number height "cm"
        number weight "kg"
        object membership "plan, startDate, endDate, status"
        date joinedAt
    }
    MEMBERSHIP {
        ObjectId _id PK
        string name
        number price "BDT"
        number durationInMonths
        string[] features
        string description
        boolean isActive
    }
    WORKOUT {
        ObjectId _id PK
        ObjectId user FK
        string exerciseName
        string category "cardio | strength | flexibility | sports | other"
        number duration "minutes"
        number caloriesBurned
        number sets
        number reps
        number weightUsed "kg"
        string notes
        date date
    }
    INVOICE {
        ObjectId _id PK
        string invoiceNumber UK
        ObjectId user FK
        ObjectId plan FK
        string planName "snapshot"
        string type "new | renewal"
        number amount "BDT"
        number chargedAmount
        string chargedCurrency
        string status "pending | paid | expired"
        date periodStart
        date periodEnd
        date paidAt
        string stripeSessionId UK
        string stripePaymentIntentId
    }
    PAYMENT {
        ObjectId _id PK
        ObjectId user FK
        ObjectId invoice FK
        number amount
        string currency
        string method
        string status "succeeded"
        string stripeSessionId
        string stripePaymentIntentId
        date paidAt
    }
```

All collections also have Mongoose `createdAt` / `updatedAt` timestamps. `User.membership.status` is `none`, `active` or `expired`; an active membership past its end date is flipped to `expired` the next time the member's profile is loaded (`GET /api/auth/me`).

## 6. REST API

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | public | Create a member account, returns JWT |
| POST | `/api/auth/login` | public | Log in, returns JWT and role |
| GET | `/api/auth/me` | member | Current user with populated plan |
| PUT | `/api/users/profile` | member | Update profile and body metrics |
| GET | `/api/memberships` | public | List active plans |
| POST / PUT / DELETE | `/api/memberships[/:id]` | admin | Manage plans |
| POST | `/api/workouts` | member | Log a workout |
| GET | `/api/workouts` | member | Own workout history |
| GET | `/api/workouts/stats` | member | Totals, 7-day trend, streak |
| DELETE | `/api/workouts/:id` | member | Remove a workout |
| GET | `/api/admin/stats` | admin | Dashboard totals |
| GET / PUT / DELETE | `/api/admin/members[/:id]` | admin | Search, edit, remove members |
| POST | `/api/billing/checkout` | member | Create invoice + Stripe Checkout session, returns Stripe URL |
| GET | `/api/billing/confirm?session_id=` | member | Verify a payment with Stripe after redirect and activate/extend the plan |
| POST | `/api/billing/webhook` | Stripe | Signed webhook, activates the plan even if the browser never returns |
| GET | `/api/billing/invoices` | member | Own paid invoices |
| GET | `/api/billing/admin/invoices` | admin | All paid invoices and total revenue |

`POST /api/memberships/subscribe/:planId` now returns `402 Payment required`: plans can no longer be activated without paying.

## 7. Billing flow (Stripe test mode)

```mermaid
sequenceDiagram
    participant M as Member (React)
    participant A as Express API
    participant S as Stripe Checkout
    participant D as MongoDB
    M->>A: POST /billing/checkout {planId}
    A->>D: create Invoice (pending, type new or renewal)
    A->>S: create Checkout session (metadata: invoiceId)
    A-->>M: Stripe URL
    M->>S: pay with test card
    S-->>M: redirect to /dashboard/membership?session_id=...
    M->>A: GET /billing/confirm?session_id=...
    A->>S: retrieve session, check payment_status = paid
    A->>D: Invoice pending to paid (only once), extend membership, create Payment
    A-->>M: paid invoice
    S-->>A: webhook checkout.session.completed (same fulfilment, ignored if already paid)
```

How it works:
- Each purchase creates an **Invoice** (`INV-YYYYMMDD-XXXXX`). It becomes `paid` only after Stripe confirms the payment.
- Paying for the plan the member already has creates a **renewal** invoice. If the plan has not expired yet, the new period starts at the current end date, so no paid time is lost.
- The browser confirmation and the webhook share one fulfilment function. The invoice is moved from `pending` to `paid` with a single atomic update, so the membership can never be extended twice for one payment.
- Plan prices are stored in BDT. Stripe is charged in `STRIPE_CURRENCY` (default `usd`), converted with `STRIPE_BDT_PER_UNIT` (default 120). The BDT amount is kept on the invoice.
- Each payment buys one fixed period (one-time Checkout payment); the member renews manually with the "Renew Plan" button. Automatic recurring Stripe Subscriptions are not implemented.
- Card details are entered on Stripe's hosted page and never reach this server.

### Stripe setup
1. Create a free Stripe account and stay in **Test mode**.
2. Copy the secret key (`sk_test_...`) from Developers, API keys.
3. On Render set `STRIPE_SECRET_KEY`, `CLIENT_URL` (the Vercel URL) and optionally `STRIPE_CURRENCY`, `STRIPE_BDT_PER_UNIT`.
4. Optional webhook: add endpoint `https://gym-membership-fitness-tracker.onrender.com/api/billing/webhook` for events `checkout.session.completed` and `checkout.session.expired`, and put its signing secret in `STRIPE_WEBHOOK_SECRET`.
5. Test card: `4242 4242 4242 4242`, any future expiry, any CVC.

## 8. Deployment

| Part | Host | Notes |
|---|---|---|
| Frontend | Vercel | `VITE_API_URL` = API URL ending in `/api`; `frontend/vercel.json` rewrites all paths to `index.html` so page refreshes and Stripe redirects work |
| Backend | Render | Env vars: `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL`, `STRIPE_*` (see `backend/.env.example`) |
| Database | MongoDB Atlas | Cluster reached through `MONGO_URI` |

Both Vercel and Render redeploy automatically when `main` is pushed. The Render free tier sleeps when idle, so the first request after a quiet period can take up to a minute.
