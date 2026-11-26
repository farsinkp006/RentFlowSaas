import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    openapi: '3.0.3',
    info: {
      title: 'RentFlow Multi-Tenant SaaS API',
      version: '1.0.0',
      description: 'India-first multi-tenant rental management, idempotent billing engine, UPI/Razorpay reconciliation, and tenant portal APIs.',
    },
    paths: {
      '/api/auth/login': { post: { summary: 'Owner email/password login (HTTP-only session cookie)' } },
      '/api/auth/otp': { post: { summary: 'Tenant phone OTP send & verify (rate & attempt limited)' } },
      '/api/billing/generate': { post: { summary: 'Idempotent monthly rent invoice generation' } },
      '/api/payments/record': { post: { summary: 'Record manual/offline payment with FIFO allocation & receipt' } },
      '/api/payments/generate-link': { post: { summary: 'Create on-demand UPI payment link' } },
      '/api/webhooks/payment': { post: { summary: 'Gateway webhook receiver (Razorpay / Mock) with idempotency' } },
      '/api/reminders/send': { post: { summary: 'Dispatch WhatsApp/SMS reminder for an invoice' } },
      '/api/jobs/run': { post: { summary: 'Trigger pg-boss background billing, reminder, or late-fee worker' } },
      '/api/deposits/settle': { post: { summary: 'Add deposit deductions and execute move-out settlement' } },
      '/api/expenses': { post: { summary: 'Record property/unit operational expenses' } },
      '/api/maintenance/create': { post: { summary: 'Tenant maintenance request submission' } },
      '/api/maintenance/update': { post: { summary: 'Owner ticket workflow & optional tenant billing' } },
      '/api/utilities/readings': { post: { summary: 'Set utility tariffs, log meter readings, and bill to invoices' } },
      '/api/documents': { post: { summary: 'Add document vault record' } },
      '/api/esign': { post: { summary: 'Aadhaar eSign request & completion hook' } },
      '/api/import': { post: { summary: 'Bulk CSV validation preview and atomic import' } },
      '/api/staff': { post: { summary: 'Invite staff & update RBAC permission matrix' } },
      '/api/billing/subscription': { post: { summary: 'Manage SaaS subscription plans and dunning state' } },
      '/api/autopay': { post: { summary: 'Provision tenant Virtual Accounts & UPI AutoPay mandates' } },
      '/api/admin/impersonate': { post: { summary: 'Super Admin audited organization impersonation' } },
    },
  });
}
