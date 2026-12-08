# QueueLess – Smart Queue Management System

A full-stack, real-time smart queue management platform built with React (Vite) + Tailwind CSS, Node.js + Express, PostgreSQL, and Socket.IO.

## Modules Overview

### Module 1: Landing Page & Authentication
- Responsive landing page with Hero, Features, How It Works, Pricing, and About sections.
- Role-based authentication (Business Owner & Staff) with bcrypt password hashing and JWT sessions.
- Secure business linking via unique 8-character business join codes.

### Module 2: Business Owner Dashboard & Customer Queue System
- **Business Owner Dashboard (`/dashboard`)**:
  - Live statistics: Total Customers, Waiting in Line, and Completed Today.
  - Full queue management: create, edit, delete, pause, and activate queues.
  - Per-queue dynamic QR code generation with instant on-screen display, PNG download, and printable standee poster view.
  - Queue details drill-down with live token views (waiting, serving, completed).
  - Business profile settings: address, phone, category, opening hours, and description.
- **Customer Queue System (`/queue/:queueId` & `/token/:tokenId`)**:
  - Direct QR scan or link access with zero mandatory registration.
  - Concurrency-safe, sequential token generation (e.g., `A-001`, `A-002`).
  - Digital token tracking screen showing people ahead, estimated wait time (`peopleAhead * avgServiceDuration`), and currently serving counter.
  - Audio/visual notifications when called to counter and customer cancel/leave option.

### Module 3: Staff Dashboard & Real-Time Socket.IO Synchronization
- **Staff Console (`/staff`)**:
  - Staff login with email, password, and linked business code.
  - Queue switcher and customizable counter name (`Counter 1`, `Room A`, etc.).
  - Big prominent operator panel with **Call Next**, **Complete**, **Skip**, and **Recall** actions.
  - Real-time waiting list, skipped customers tab with recall, and completed history.
  - Walk-in customer generator for in-person visitors without mobile phones.
- **Real-Time Updates (Socket.IO)**:
  - Instant synchronization across all connected owner dashboards, staff consoles, and customer screens without manual browser refresh.
  - Dynamic estimated waiting time recalculation as positions change.

---

## Project Structure
```
queueless/
├── client/                     React + Vite + Tailwind CSS
│   └── src/
│       ├── components/         Navbar, Footer, Button, FormField, Logo, RoleTabs, AuthShell, QRCodeModal, QueueModal
│       ├── context/            AuthContext (session state)
│       ├── pages/              Landing, Login, Register, Account, OwnerDashboard, StaffDashboard, CustomerJoin, CustomerToken
│       ├── utils/              audio.js (Web Audio synthesizer chime)
│       ├── socket.js           Socket.IO client connection
│       └── api.js              fetch wrapper + token storage
└── server/                     Node.js + Express + PostgreSQL + Socket.IO
    ├── schema.sql              businesses, users, queues, queue_tokens tables
    └── src/
        ├── index.js            HTTP + Socket.IO server setup
        ├── db.js               PostgreSQL connection pool
        ├── migrate.js          Database schema migrator
        ├── socket.js           Socket.IO rooms & broadcast helpers
        ├── middleware/         auth.js (JWT verify + role guards)
        └── routes/
            ├── auth.js         Register, Login, Me
            ├── business.js     Profile, Stats, Staff list
            ├── queues.js       Queue CRUD & QR generation
            ├── tokens.js       Call Next, Complete, Skip, Recall, Cancel
            └── public.js       Public queue info, customer join & live token tracking
```

---

## Setup & Running

### 1. Database
Make sure PostgreSQL is running with a database named `queueless` (or configure your connection string in `server/.env`).

```bash
cd server
npm run migrate
```

### 2. Backend Server
```bash
cd server
npm run dev
# Running on http://localhost:5000 (API & Socket.IO)
```

### 3. Frontend Client
```bash
cd client
npm run dev
# Running on http://localhost:5173 (proxies /api and /socket.io to :5000)
```

---

## API Reference

### Authentication
- `POST /api/auth/register` – Owner (creates business) or Staff (joins with business code)
- `POST /api/auth/login` – Login with email + password
- `GET /api/auth/me` – Current user session info

### Business & Overview
- `GET /api/business/profile` – Get business profile
- `PUT /api/business/profile` – Update business profile (Owner only)
- `GET /api/business/stats` – Overview stats (total, waiting, serving, completed today)
- `GET /api/business/staff` – List staff members

### Queues
- `GET /api/queues` – List all queues with live counters
- `POST /api/queues` – Create a new queue (Owner only)
- `GET /api/queues/:id` – Queue details and tokens
- `PUT /api/queues/:id` – Update queue settings (Owner only)
- `DELETE /api/queues/:id` – Delete queue (Owner only)
- `GET /api/queues/:id/qr` – Generate QR code data URL and print standee

### Tokens (Staff Console)
- `POST /api/tokens/:queueId/call-next` – Call next waiting customer
- `POST /api/tokens/:tokenId/status` – Update status (`serving`, `completed`, `skipped`, `cancelled`, `waiting`)
- `POST /api/tokens/:tokenId/recall` – Re-announce customer to counter

### Public (Customer Queue System)
- `GET /api/public/queue/:id` – Public queue info and currently serving status
- `POST /api/public/queue/:id/join` – Join queue without registration (concurrency safe)
- `GET /api/public/token/:tokenId` – Live customer tracking page
- `POST /api/public/token/:tokenId/cancel` – Customer leaves queue
