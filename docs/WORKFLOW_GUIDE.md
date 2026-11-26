# RentFlow End-to-End Workflow Guide
### From Rental Owner Operations to Tenant Rent Payment

This guide walks through how **RentFlow** operates in real life—connecting a **Rental Business Owner / Property Manager** on one side and the **Tenant (Rent Payer)** on the other, across the full rental lifecycle in India.

---

## 1. High-Level Ecosystem Overview

```mermaid
flowchart LR
    subgraph Owner["🏢 Rental Owner & Staff Workspace"]
        O1["Sign In (/login)"] --> O2["Onboard / Bulk CSV Import (/import)"]
        O2 --> O3["Configure Agreements, Utilities & Staff (/documents, /utilities, /staff)"]
        O3 --> O4["Monitor Dashboard & Collect Cash/UPI (/)"]
        O4 --> O5["Track Expenses, Maintenance & Deposits (/expenses, /maintenance, /deposits)"]
    end

    subgraph Engine["⚙️ Automated RentFlow Core (pg-boss + Billing Engine)"]
        E1["Idempotent Invoice Generator (Pro-rata, Escalation, GST)"]
        E2["Late Fee Evaluator (Grace Period + Cap)"]
        E3["WhatsApp / SMS Reminder Scheduler"]
        E4["FIFO Payment Reconciliation & Sequential Receipts"]
    end

    subgraph Tenant["📱 Tenant Self-Serve Portal"]
        T1["Receive WhatsApp / SMS Link"] --> T2["OTP Login (/portal/login)"]
        T2 --> T3["View Dues in EN / ML / HI (/portal)"]
        T3 --> T4["Pay via UPI / AutoPay / Virtual A/C (/dev/mock-pay/...)"]
        T4 --> T5["Download Official Receipt (/portal/receipt/...)"]
        T3 --> T6["Raise Maintenance Ticket"]
    end

    O3 --> E1
    E1 --> E3
    E3 --> T1
    T4 --> E4
    E4 --> O4
    T6 --> O5
```

---

## 2. Journey Part A: The Rental Owner's Perspective

### Step 1: Signing In & Organization Setup
1. **Authentication (`/login`):**
   - The owner (e.g., *Rajesh Menon* of *GreenView Properties India*) signs in with email and password (`POST /api/auth/login`).
   - Passwords are verified via `bcrypt`, and a **30-day HTTP-only `rentflow_session` cookie** signed with `jose` is stored against an active row in the PostgreSQL `Session` table.
2. **Organization Context & Multi-Tenancy:**
   - Every property, unit, tenant, invoice, and payment is strictly scoped by `organizationId`.
   - Organization defaults include Indian `GSTIN`, `PAN`, bank settlement account, `UPI ID` (e.g., `greenview@icici`), sequential prefixes (`GVP-INV-` and `GVP-REC-`), billing day (`1st`), and grace period (`5 days`).

---

### Step 2: Migrating from Notebooks/Excel (`/import`)
Instead of typing 20–500 units one by one, the owner opens **Bulk Import (`/import`)**:
1. Pastes or uploads a CSV containing `property_name, property_type, address, city, state, pincode, unit_number, unit_type, rent_rupees, deposit_rupees, tenant_name, tenant_phone, tenant_email`.
2. Clicks **`1. Validate & Preview Rows`** (`POST /api/import`, `action: 'preview'`):
   - Normalizes 10-digit Indian mobile numbers to `+91XXXXXXXXXX`.
   - Flags invalid property types, negative rents, missing cities, or duplicate unit numbers within the same property.
3. Clicks **`2. Commit Valid Rows to Database`** (`action: 'commit'`):
   - Inside a 30-second atomic transaction, RentFlow creates/upserts the `Property`, `Unit`, `Tenant`, active 11-month `Lease`, and `LeaseTenant` (`isPrimaryPayer: true`), and records an `ImportJob` audit entry.

---

### Step 3: Agreements, KYC Vault & Aadhaar eSign (`/documents`)
1. **Legal Agreement Generation:**
   - Using the versioned `AgreementTemplate` (Standard 11-Month Residential Rental Agreement for Kerala), the owner selects a lease and previews the auto-populated contract (`{{landlord_name}}`, `{{tenant_name}}`, `{{unit_number}}`, `{{rent_amount_figures}}`, `{{security_deposit_figures}}`, witnesses, escalation %).
   - A built-in legal notice banner reminds the owner to have the agreement reviewed by a qualified advocate before execution and stamp duty payment.
2. **Document Vault & eSign:**
   - The owner stores Aadhaar/PAN KYC documents (masked as `XXXX-XXXX-4512` in UI), police verification, and agreements with optional expiry dates (`POST /api/documents`).
   - Using the provider-agnostic `IEsignProvider` hook (`POST /api/esign`), the owner can click **`✍ Send eSign`** (`esignStatus: 'SENT'`) and track completion (`esignStatus: 'SIGNED'`).

---

### Step 4: Utility Meter Billing (`/utilities`)
For properties with sub-meters (electricity, water, gas):
1. The owner configures per-unit utility tariffs (e.g., ₹9.50/kWh) via **Set Property Tariff Rate** (`UtilityRate`).
2. Each month, the owner enters `previousReading` and `currentReading` for a unit (`POST /api/utilities/readings`, `action: 'record_reading'`).
3. RentFlow computes `unitsConsumed × ratePerUnitPaise` using exact integer arithmetic (`BigInt` paise—zero floating-point rounding).
4. Clicking **`Bill to Invoice →`** (`action: 'bill_reading'`) appends an `ELECTRICITY` / `WATER` `InvoiceLineItem` onto the unit's open invoice and marks the reading `isBilled = true`.

---

### Step 5: Automated Monthly Billing, Escalation & Reminders
At the start of each cycle, dues are generated either automatically by the **`pg-boss` background scheduler** (`src/jobs/workers/billing.worker.ts`) or manually on the Owner Dashboard via **`⚡ Generate Current Month Dues`** (`POST /api/billing/generate`):

1. **Idempotency Guarantee:**
   - A database unique constraint `@@unique([leaseId, billingCycleStart, billingCycleEnd])` ensures running the billing job twice never creates duplicate invoices.
2. **Smart Billing Engine (`src/modules/billing/billing.engine.ts`):**
   - **Escalation:** Automatically compounds rent (e.g., +5% every 11 months) from `lease.startDate`.
   - **Pro-Rata:** Adjusts rent and CAM charges by exact active days if the tenant moved in or out mid-month (handling 28/29/30/31-day months accurately).
   - **Commercial GST:** Adds 18% GST (`taxPaise`) on commercial shop/office leases where `isGstApplicable = true`.
   - **Advance Credit Carry-Forward:** Applies any existing `Tenant.advanceBalancePaise` automatically.
3. **Payment Link & WhatsApp Dispatch:**
   - Calls `getPaymentGateway().createPaymentLink(...)` (swappable between `MockPaymentGateway` in sandbox and `RazorpayGateway` in production).
   - Dispatches an automated WhatsApp message containing the tenant name, unit, due date, ₹ amount, and instant UPI payment link.
4. **Automated Escalation & Late Fees (`reminder.worker.ts` & `latefee.worker.ts`):**
   - Reminder worker sends messages based on `ReminderRule` offsets (e.g., `-3` days before due, `0` due date, `+3` days overdue).
   - Late fee worker checks if `daysOverdue > lease.lateFeeGraceDays`, applies `FLAT`, `PERCENTAGE`, or `PER_DAY` late fees up to `lateFeeCapPaise`, and flips the invoice status to `OVERDUE`.

---

### Step 6: Collecting Rent (Online UPI or Offline Cash/Cheque)
- **Online Collections:** Handled automatically via webhook (`POST /api/webhooks/payment`) or **UPI AutoPay** (`POST /api/autopay`)—see Part B below.
- **Offline / Manual Collections (`+ Quick Record Payment` on `/`):**
  1. When a tenant hands over cash, cheque, or transfers directly via NEFT/UPI outside the link, the owner clicks **`+ Quick Record Payment`**.
  2. Selects the tenant (auto-filling their current due), enters the ₹ amount, picks mode (`CASH`, `UPI`, `BANK_TRANSFER`, `CHEQUE`), and optionally enters a UTR/reference number (`POST /api/payments/record`).
  3. **FIFO Allocation (`allocatePaymentFIFO`):** If the tenant has multiple unpaid invoices (e.g., March + April), the payment automatically settles the **oldest due invoice first**. Any excess over total dues is stored in `Tenant.advanceBalancePaise`.
  4. **Instant Sequential Receipt & Confirmation:** Generates `GVP-REC-xxxx`, increments the org's receipt counter atomically, and sends a WhatsApp payment confirmation.

---

### Step 7: Managing Maintenance, Expenses & Staff (`/maintenance`, `/expenses`, `/staff`)
- **Maintenance (`/maintenance`):** Owner sees tickets submitted by tenants from the portal, updates status (`OPEN` → `ASSIGNED` → `IN_PROGRESS` → `RESOLVED`), assigns a technician, enters `actualCostRupees`, and optionally checks **`Bill tenant`**—which automatically attaches an `ADJUSTMENT` line item to the tenant's open invoice.
- **Expenses & P&L (`/expenses`):** Owner logs plumbing, electrical, painting, property tax, or salary expenses. RentFlow calculates live **Property-wise Net Income = Collected Rent − Expenses**.
- **Staff & RBAC (`/staff`):** Owner invites a `MANAGER` or collection `STAFF` member and configures granular permissions (`canRecordPayment`, `canViewFinancials`, `canDeleteTenant`, `canWaiveCharges`, etc.), with all mutations logged in `AuditLog`.

---

### Step 8: Move-Out & Deposit Settlement (`/deposits`)
When a tenant vacates:
1. The owner opens **Deposits (`/deposits`)** and inspects the held security deposit (`totalReceivedPaise`).
2. Adds any **`DAMAGE_DEDUCTION`** (e.g., wall repainting) or **`UNPAID_RENT_DEDUCTION`** (`POST /api/deposits/settle`, `action: 'deduct'`).
3. Clicks **`Finalize Move-Out & Refund`** (`action: 'settle'`):
   - Computes final refundable balance (`computeDepositSettlement`).
   - Logs a `REFUND` `DepositTransaction` and marks `Deposit.status = 'SETTLED'`.
   - Transitions `Lease.status` → `TERMINATED`, `Unit.status` → `VACANT`, and `Tenant.status` → `VACATED`.
4. Prints the official **Security Deposit Final Settlement Statement** (`/deposits/[id]/settlement`).

---

## 3. Journey Part B: The Tenant's Perspective (Rent Payer)

```mermaid
sequenceDiagram
    actor Tenant as 📱 Tenant (e.g., Arun Kumar)
    participant WA as 💬 WhatsApp / SMS
    participant Portal as 🌐 Tenant Portal (/portal)
    participant Checkout as 💳 UPI Checkout (/dev/mock-pay/...)
    participant Webhook as 🔗 Payment Webhook (/api/webhooks/payment)
    participant DB as 🗄️ PostgreSQL + Ledger

    WA->>Tenant: "Rent invoice GVP-INV-1005 for ₹24,000 is due. Pay: link"
    Tenant->>Portal: Opens /portal/login -> enters +919847012345
    Portal->>WA: Sends 6-digit hashed OTP (5-min expiry, max 5 attempts)
    Tenant->>Portal: Enters OTP -> receives 7-day HTTP-only session cookie
    Tenant->>Portal: Switches language (English / മലയാളം / हिन्दी)
    Tenant->>Checkout: Clicks "Pay Now via UPI / GPay / PhonePe"
    Checkout->>Tenant: Displays ₹ amount, UPI ID & dynamic UPI QR Code
    Tenant->>Webhook: Completes UPI payment (gateway sends signed webhook)
    Webhook->>DB: Verifies signature & checks WebhookEvent idempotency
    Webhook->>DB: Allocates funds FIFO, marks Invoice PAID, issues Receipt GVP-REC-xxxx
    Webhook->>WA: Sends instant WhatsApp confirmation + receipt number
    Tenant->>Portal: Downloads printable GST-compliant receipt (/portal/receipt/[id])
```

### Step 1: Receiving the Rent Reminder
- The tenant receives a WhatsApp or SMS message generated by RentFlow's template engine:
  > *"Dear Arun Kumar, rent invoice GVP-INV-1005 for ₹24,000 (Flat A-101) is generated. Due date: 01/10/2026. Pay instantly via UPI: ..."*

### Step 2: Mobile-First OTP Login (`/portal/login`)
1. The tenant visits `/portal/login` on their phone and enters their mobile number (e.g., `+919847012345`).
2. `POST /api/auth/otp` (`action: 'send'`) generates a 6-digit OTP, stores its SHA-256 hash in `OtpVerification` with a **5-minute expiration** and **maximum 5 attempts**, and sends it via WhatsApp/SMS.
3. Entering the OTP (`action: 'verify'`) issues a **7-day HTTP-only `rentflow_session` cookie** and logs the tenant into `/portal`.

### Step 3: Viewing Dues in Their Preferred Language (`/portal`)
- At the top of `/portal`, the tenant can switch cleanly between **English (`en-IN`)**, **മലയാളം (`ml-IN`)**, and **हिन्दी (`hi-IN`)**.
- The tenant immediately sees:
  - **Current Outstanding Due Card:** Balance in Indian currency format (`₹24,000`), due date (`DD/MM/YYYY`), and status badge (`ISSUED`, `PARTIALLY_PAID`, or `OVERDUE`).
  - **Dedicated Virtual Account / UPI AutoPay Badge** (if enabled in Phase 4 `/billing`): Shows their dedicated NEFT/IMPS account number (`22233300...` / IFSC `YESB0CMSNOC`) or active `UPI AutoPay` mandate.
  - **Premises & Lease Details:** Unit number, property name, monthly rent, and security deposit held.

### Step 4: Paying Rent via UPI (`/dev/mock-pay/[linkId]`)
1. Tapping **`⚡ Pay Now via UPI / GPay / PhonePe`** opens the checkout screen (auto-generating a payment link via `POST /api/payments/generate-link` if one wasn't already created).
2. Displays the exact payable amount, landlord UPI ID, and a scannable **UPI QR code** (`upi://pay?pa=...&am=...&cu=INR`).
3. Once paid (or simulated in sandbox via `✓ Simulate Successful UPI Payment`):
   - `POST /api/webhooks/payment` verifies the gateway signature (`RazorpayGateway` HMAC-SHA256 or `MockPaymentGateway`).
   - Checks `WebhookEvent` uniqueness (`@@unique([provider, eventId])`) so duplicate gateway callbacks never double-credit.
   - Records the `Payment`, allocates funds FIFO, updates the `Invoice` status (`PARTIALLY_PAID` or `PAID`), increments `receiptNextNumber`, and dispatches a WhatsApp payment receipt.
   - *(If a payment fails, `status: 'FAILED'` is logged cleanly without clearing the balance, and the tenant receives a retry notice.)*

### Step 5: Downloading Official Receipts & Raising Maintenance Tickets
- **Official Printable Receipt (`/portal/receipt/[id]`):**
  - Under **Payment History & Receipts**, the tenant clicks **`View Receipt`** to view the branded receipt showing landlord address, `GSTIN`, `PAN`, sequential receipt number (`GVP-REC-xxxx`), UTR/reference number, and **`🖨️ Print / Save as PDF`**.
- **Maintenance Requests (`/portal` → `POST /api/maintenance/create`):**
  - If there is a plumbing, electrical, or appliance issue, the tenant selects a category, describes the problem, and taps **`Submit Ticket to Landlord`**.
  - The ticket immediately appears on the owner's `/maintenance` queue and Dashboard with live status tracking (`OPEN` → `ASSIGNED` → `RESOLVED`).

---

## 4. Platform SaaS & Super Admin Perspective (`/billing` & `/admin`)
Behind the scenes, the RentFlow platform owner oversees all landlord organizations:
1. **Per-Unit Subscription Billing (`/billing`):**
   - Organizations subscribe to `FREE` (up to 5 units, ₹0), `STARTER` (up to 25 units, ₹49/unit/mo), `PRO` (up to 150 units, ₹39/unit/mo), or `BUSINESS` (up to 500 units, ₹29/unit/mo), billed with 18% GST.
   - Unit quotas (`canAddUnit`) and dunning states (`ACTIVE` / `PAST_DUE`) are tracked per organization.
2. **Super Admin Control Center (`/admin`):**
   - Displays total organizations, total units managed, platform MRR, and past-due alerts.
   - Provides **Audited Support Impersonation** (`POST /api/admin/impersonate`), writing an immutable `AuditLog(action: IMPERSONATE)` record whenever a support admin inspects an organization.
3. **Testing & Integration Sandbox (`/dev/simulator` & `/api/openapi`):**
   - Developers and owners in sandbox mode can inspect every mocked WhatsApp/SMS/OTP message, trigger `pg-boss` workers (`billing`, `reminder`, `latefee`), simulate `SUCCESS`/`FAILED` webhooks, and inspect the OpenAPI 3.0 spec at `/api/openapi`.
