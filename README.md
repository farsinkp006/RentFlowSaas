# RentFlow — Multi-Tenant Rent Collection & Property Management SaaS (India)

RentFlow is a full-stack, multi-tenant SaaS application designed for Indian landlords, PG/hostel operators, commercial space owners, and equipment rental businesses.

## Architecture Overview
- **Framework:** Next.js 15 (App Router) + TypeScript + Tailwind CSS
- **Database & ORM:** PostgreSQL (Neon / Docker) + Prisma ORM
- **Financial Precision:** All currency stored exclusively as 64-bit integer **paise** (`BigInt`), formatted in Indian numbering (`₹1,23,456`) and `DD/MM/YYYY` IST (`Asia/Kolkata`).
- **Background Jobs:** `pg-boss` (PostgreSQL-backed queue) behind an abstract `IJobQueue` interface.
- **Provider-Agnostic Integrations:**
  - Payment Gateways (`IPaymentGateway`): `RazorpayGateway` + `MockPaymentGateway`
  - Notifications (`INotificationProvider`): `WhatsAppProvider` (Meta Cloud), `SmsProvider` (MSG91), + `MockNotificationProvider`
  - Aadhaar eSign (`IEsignProvider`) & UPI AutoPay / Virtual Accounts (`IAutopayVirtualAccountProvider`)

## Implemented Modules (Phases 1–4)
- **Phase 1:** Auth (`jose` + `bcrypt` DB sessions, rate-limited phone OTP), Multi-tenant schema (32 models), Billing Engine (pro-rata, compounding escalation, late fees with caps, GST, FIFO payment allocation), Owner Dashboard (`/`), and Quick Record Payment.
- **Phase 2:** Razorpay payment links & idempotent webhooks, WhatsApp/SMS templates, `pg-boss` scheduled workers, Tenant Self-Serve Mobile Portal (`/portal`), Printable Receipts (`/portal/receipt/[id]`), and Dev Simulator (`/dev/simulator`).
- **Phase 3:** Security Deposits & Move-Out Settlement (`/deposits`), Property Expenses & P&L (`/expenses`), Maintenance Workflow (`/maintenance`), Utility Meter Billing (`/utilities`), Document Vault & 11-Month Kerala Agreement Renderer (`/documents`), Bulk CSV Import (`/import`), and Staff RBAC Matrix (`/staff`).
- **Phase 4:** SaaS Plans & Per-Unit Subscription Billing (`/billing`), Super Admin Control Center with Audited Impersonation (`/admin`), Dedicated Tenant Virtual Accounts & UPI AutoPay Mandates, Aadhaar eSign Hook, Multi-language i18n (`en-IN`, `ml-IN`, `hi-IN`), and OpenAPI 3.0 Spec (`/api/openapi`).

## Local Setup & Commands

1. Copy `.env.example` to `.env` and configure `DATABASE_URL` (either Neon Postgres or `docker compose up -d`).
2. Install dependencies and push schema:
   ```bash
   npm install
   npx prisma db push
   npm run db:seed
   ```
3. Run tests:
   ```bash
   npm test
   ```
4. Start the application:
   ```bash
   npm run dev
   ```

## Seeded Test Credentials
- **Owner Login (`/login`):** `rajesh@greenviewproperties.in` / `Password@123`
- **Tenant OTP Login (`/portal/login`):** `+919847012345` (Dev auto-OTP: `123456`)
