# PULSE — Gym Membership & Fitness Tracker System

A full-stack MERN application (MongoDB, Express, React, Node.js) for the CSE-323 Web Programming project.
It covers three modules: **TRACK** (workouts, history, streak), **MEASURE** (BMI, body metrics) and
**MANAGE** (membership plans, Stripe test-mode payments, invoices, admin member management), with
separate **Member** and **Admin** roles secured by JWT and role-based access control.

- Live app: https://gym-membership-fitness-tracker.vercel.app
- API: https://gym-membership-fitness-tracker.onrender.com
- Architecture, database schema, API list and billing flow: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Demo accounts (created by `npm run seed`)

| Role | Email | Password |
|---|---|---|
| Admin | admin@gymtracker.com | admin123 |
| Member | member@gymtracker.com | member123 |

Payments run in Stripe **test mode**: use card `4242 4242 4242 4242`, any future expiry, any CVC.

## Run locally

```bash
# Backend
cd backend
npm install
cp .env.example .env     # then fill in MONGO_URI, JWT_SECRET and your Stripe test key
npm run seed             # WARNING: wipes and recreates demo data
npm run dev              # http://localhost:5000

# Frontend (new terminal)
cd frontend
npm install
npm run dev              # http://localhost:5173
```

See `SETUP_GUIDE.md` for more detail.
