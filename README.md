# Orqiva ERP 🏛️
### High-Performance Bespoke Modular Enterprise Monolith

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Architecture: Modular Monolith](https://img.shields.io/badge/Architecture-Modular%20Monolith-blue.svg)](#architecture)
[![SOC2 Type II](https://img.shields.io/badge/Compliance-SOC2%20Type%20II%20Ready-emerald.svg)](#security--compliance)
[![TypeScript: Strict](https://img.shields.io/badge/TypeScript-Strict%20Mode-blue.svg)](#tech-stack)

**Orqiva** is an enterprise-grade ERP system engineered as a **Modular Monolith**, delivering hotel-level luxury UI/UX and uncompromising transactional integrity for **Inventory**, **Point of Sale (POS)**, **Double-Entry Accounting**, and **Human Resources (HR)**.

---

## 🏗️ Architecture & Domain Isolation

Orqiva applies Domain-Driven Design (DDD) to isolate business concerns into autonomous internal modules within a unified Next.js + Node.js runtime:

```
src/
├── app/                  # Next.js 15 App Router & Server Actions
│   ├── (auth)/           # Enterprise Authentication & MFA
│   └── (dashboard)/      # Domain Views (Overview, Inventory, POS, Accounting, HR)
├── components/           # Bespoke Luxury UI System (Tailwind + Framer Motion)
│   ├── ui/               # Hotel-grade primitives (Cards, Buttons, Badges)
│   ├── layout/           # Sidebar, Header, Breadcrumbs
│   └── dashboard/        # Bento KPI Grid, Audit Feed, Logistics Health
├── modules/              # Core Business Domains (Modular Monolith)
│   ├── core/             # Shared Kernel & Result<T, E> Pattern
│   ├── auth/             # Granular RBAC Matrix & Token Management
│   ├── inventory/        # Multi-Warehouse Routing, AVCO Valuation, Row Locks
│   ├── pos/              # Session Lifecycle, Cart, Cash & Card Checkout
│   ├── accounting/       # Strict Double-Entry Ledger Invariant Engine
│   └── hr/               # Personnel Directory & Automated Payroll Calculator
├── lib/                  # Infrastructure (Prisma Client, Redis, BullMQ, Audit)
└── prisma/               # Schema, PostgreSQL composite indexes, Seed master data
```

---

## 🔒 Security, Concurrency & Compliance

### 1. Mathematical Invariant Double-Entry Accounting
* Modeled on strict Odoo/IFRS principles: Every posted journal entry enforces $\sum \text{Debit} \equiv \sum \text{Credit}$.
* Floating-point discrepancies are strictly eliminated using high-precision database decimals (`DECIMAL(18, 4)`).

### 2. High-Concurrency Row Locking
* High-volume concurrent checkouts from multiple POS terminals are protected from overselling race conditions via explicit PostgreSQL row-level locks:
  ```sql
  SELECT id, quantity, "reservedQuantity" FROM stock_quants WHERE ... FOR UPDATE
  ```

### 3. Immutable Audit Trails (SOC-2 & GDPR Compliant)
* Every sensitive action (ledger posting, stock adjustment, cashier session reconciliation) emits an immutable event to the `audit_logs` ledger with actor identity, before/after state snapshots, and IP provenance.

### 4. Granular Role-Based Access Control (RBAC)
* Explicit role hierarchies for:
  * `SUPER_ADMIN` – Full governance across domains
  * `ACCOUNTANT` – General ledger, chart of accounts, tax reports
  * `INVENTORY_MANAGER` – Physical warehouses, quants, transfers
  * `CASHIER` – POS sessions and order register
  * `HR_MANAGER` – Payroll execution and employee files
  * `AUDITOR` – Read-only immutable compliance inspection

---

## 🎨 Hotel-Grade UI/UX Design System

Developed using **StitchMCP** and **21st** themes:
* **Palette:** Deep Obsidian Slate (`#070a12`, `#0c111d`), Warm Amber Gold accents (`#f59e0b`), Royal Emerald (`#10b981`), and Indigo (`#6366f1`).
* **Micro-interactions:** Framer Motion spring physics on buttons, cards, and modal sheets.
* **Responsive Layout:** Adaptive sidebar navigation with real-time cluster health indicators.

---

## 🚀 Getting Started

### 1. Prerequisites
* Node.js v20+ / v24+
* PostgreSQL 15+
* Redis 7+

### 2. Installation
```bash
# Clone the repository
git clone https://github.com/zaltrex-tech/Orqiva-ERP.git
cd Orqiva-ERP

# Install dependencies
npm install

# Setup environment variables (JWT_SECRET and the DB password have no default)
cp .env.example .env
node scripts/generate-secrets.mjs >> .env

# Generate Prisma Client
npx prisma generate

# Seed Master Enterprise Data (Admin, Accounts, Warehouses, Products)
npm run prisma:seed
```

### 3. Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to view the executive ERP console.

### 4. Running Unit Tests
```bash
npm run test
```

---

## 👥 Master Enterprise Users (Development Seed)

`npm run prisma:seed` creates these accounts. **There is no default password.** The seed
generates a strong random one, prints it once at the end of the run, and saves it to
`.orqiva-seed-credentials.json` (gitignored, mode 0600). To choose your own, set
`SEED_ADMIN_PASSWORD` (minimum 12 characters) before seeding.

| Role | Email | Password | Permissions |
| :--- | :--- | :--- | :--- |
| **Super Admin** | `admin@orqiva.io` | generated by seed | Full Root Access |
| **Accountant** | `finance@orqiva.io` | generated by seed | Ledger & Tax Reconciliation |
| **Inventory Mgr** | `inventory@orqiva.io` | generated by seed | Warehouses & Transfers |
| **Senior Cashier** | `cashier@orqiva.io` | generated by seed | POS Terminal & Register |

---

## 🛡️ Authentication & API Authorization

Every `/api/v1/*` endpoint is authenticated and authorized on the server:

* **Deny by default.** `src/middleware.ts` rejects unauthenticated traffic before it reaches
  a handler: API calls get `401`, page requests redirect to `/login`. Only
  `/api/v1/auth/login`, `/api/v1/auth/logout` and `/api/v1/health` are public.
* **Two layers.** The middleware verifies the HS256 signature and expiry (Edge runtime).
  Every route handler then calls `requireAuth()` (`src/lib/api-auth.ts`), which re-reads the
  user from the database and refuses a token whose account is missing, not `ACTIVE`, or
  moved to another tenant. A deactivated user loses access immediately.
* **Role permissions.** Handlers pass the permission they need (`pos:process_sale`,
  `accounting:post_entry`, `admin:manage_users`, ...) and `hasPermission()` decides.
  A logged-in cashier calling an admin or ledger endpoint gets `403`.
* **Server-owned identity.** `tenantId`, `userId` and the audit actor always come from the
  verified token, never from the request body. Posting another tenant's id in the JSON does
  nothing.
* **No fallback identities.** The previous "development fallback" that granted `SUPER_ADMIN`
  when no token was sent is gone, and `JWT_SECRET` has no built-in default: without a 32+
  character secret the app refuses to sign or accept tokens.
* **Login hardening.** Failed logins are rate limited per IP + email (8 attempts / 10 min),
  inactive accounts are refused, and failed and successful logins are written to the audit
  ledger.

---

## 📄 License
Enterprise MIT License - Built by Zaltrex Tech & Antigravity Enterprise Architecture.
