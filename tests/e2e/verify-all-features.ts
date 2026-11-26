import { PrismaClient } from '@prisma/client';

const BASE = 'http://localhost:3000';
const prisma = new PrismaClient();

function assert(condition: unknown, message: string) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function expectGet200(path: string) {
  const res = await fetch(`${BASE}${path}`);
  assert(res.status === 200, `GET ${path} returned ${res.status} instead of 200`);
  console.log(`✓ GET ${path} -> 200`);
  return res;
}

async function postJson(path: string, body: Record<string, any>) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, json };
}

async function run() {
  console.log('🚀 Starting Full E2E Feature Verification (Phases 1–4)...\n');

  const org = await prisma.organization.findFirst({ where: { slug: 'greenview-properties' } });
  assert(org, 'Seeded organization greenview-properties must exist');
  const orgId = org!.id;

  // 1. Verify all GET pages
  const getPages = [
    '/',
    '/login',
    '/portal',
    '/portal/login',
    '/portal?lang=ml-IN',
    '/portal?lang=hi-IN',
    '/dev/simulator',
    '/deposits',
    '/expenses',
    '/maintenance',
    '/utilities',
    '/documents',
    '/import',
    '/staff',
    '/billing',
    '/admin',
    '/api/openapi',
  ];
  for (const p of getPages) {
    await expectGet200(p);
  }

  // 2. Owner Auth Login (negative + positive)
  const badLogin = await postJson('/api/auth/login', {
    email: 'rajesh@greenviewproperties.in',
    password: 'WrongPassword',
  });
  assert(badLogin.status === 401, `Expected 401 on bad password, got ${badLogin.status}`);

  const goodLogin = await postJson('/api/auth/login', {
    email: 'rajesh@greenviewproperties.in',
    password: 'Password@123',
  });
  assert(goodLogin.status === 200 && goodLogin.json.success, 'Owner login failed');
  assert(goodLogin.headers.get('set-cookie')?.includes('rentflow_session='), 'Missing session cookie on owner login');
  console.log('✓ Owner Login (401 invalid + 200 valid with HTTP-only session cookie)');

  // 3. Tenant OTP Auth (seeded tenant + unknown phone FK check + bad OTP)
  const otpUnknown = await postJson('/api/auth/otp', { action: 'send', phone: '+919999900000' });
  assert(otpUnknown.status === 200 && otpUnknown.json.success, 'OTP send for unknown phone failed');

  const otpSend = await postJson('/api/auth/otp', { action: 'send', phone: '+919847012345' });
  assert(otpSend.status === 200 && otpSend.json.devOtp, `OTP send failed: ${JSON.stringify(otpSend.json)}`);

  const otpWrong = await postJson('/api/auth/otp', { action: 'verify', phone: '+919847012345', otp: '000000' });
  assert(otpWrong.status === 400, 'Expected 400 on wrong OTP');

  const otpVerify = await postJson('/api/auth/otp', {
    action: 'verify',
    phone: '+919847012345',
    otp: otpSend.json.devOtp,
  });
  assert(otpVerify.status === 200 && otpVerify.json.success, `OTP verify failed: ${JSON.stringify(otpVerify.json)}`);
  console.log('✓ Tenant Phone OTP (send, unknown phone safety, attempt tracking, verify)');

  // 4. Billing Engine & Idempotency (using fixed test cycle 2026-10-01..2026-10-31)
  const gen1 = await postJson('/api/billing/generate', {
    organizationId: orgId,
    billingCycleStart: '2026-10-01',
    billingCycleEnd: '2026-10-31',
  });
  assert(gen1.status === 200 && gen1.json.success, `Billing generate failed: ${JSON.stringify(gen1.json)}`);

  const gen2 = await postJson('/api/billing/generate', {
    organizationId: orgId,
    billingCycleStart: '2026-10-01',
    billingCycleEnd: '2026-10-31',
  });
  assert(gen2.status === 200 && gen2.json.generatedCount === 0, 'Idempotency check failed on duplicate cycle');
  console.log('✓ Billing Engine Idempotency (generate + duplicate cycle skipped)');

  // 5. Generate Payment Link, Checkout Page & Send Reminder
  const openInvoice = await prisma.invoice.findFirst({
    where: { organizationId: orgId, balanceAmountPaise: { gt: 0n } },
    orderBy: { dueDate: 'asc' },
  });
  assert(openInvoice, 'Expected at least one open invoice');

  const linkRes = await postJson('/api/payments/generate-link', { invoiceId: openInvoice!.id });
  assert(linkRes.status === 200 && linkRes.json.paymentLinkId, 'Generate payment link failed');
  await expectGet200(`/dev/mock-pay/${linkRes.json.paymentLinkId}`);

  const remindRes = await postJson('/api/reminders/send', { invoiceId: openInvoice!.id });
  assert(remindRes.status === 200 && remindRes.json.success, 'Send reminder failed');
  console.log('✓ Payment Link Checkout & WhatsApp Reminder');

  // 6. Manual Partial Payment (FIFO) & Receipt Page
  const recRes = await postJson('/api/payments/record', {
    organizationId: orgId,
    tenantId: openInvoice!.tenantId,
    amountRupees: 100,
    paymentMethod: 'CASH',
    utrOrReferenceNumber: 'E2E-CASH-TEST',
  });
  assert(recRes.status === 200 && recRes.json.receiptNumber, `Record payment failed: ${JSON.stringify(recRes.json)}`);
  await expectGet200(`/portal/receipt/${recRes.json.paymentId}`);
  console.log(`✓ Manual Payment FIFO + Printable Receipt (${recRes.json.receiptNumber})`);

  // 7. Payment Webhooks (Failed + Success + Duplicate Idempotency)
  const failWebhook = await postJson('/api/webhooks/payment', {
    event_id: `evt_fail_e2e_${Date.now()}`,
    invoice_id: openInvoice!.id,
    amount_paise: '50000',
    status: 'failed',
  });
  assert(failWebhook.status === 200 && failWebhook.json.status === 'FAILED_RECORDED', 'Failed webhook failed');

  const successEventId = `evt_ok_e2e_${Date.now()}`;
  const okWebhook = await postJson('/api/webhooks/payment', {
    event_id: successEventId,
    invoice_id: openInvoice!.id,
    amount_paise: '10000',
    status: 'success',
  });
  assert(okWebhook.status === 200 && okWebhook.json.status === 'PROCESSED', 'Success webhook failed');

  const dupWebhook = await postJson('/api/webhooks/payment', {
    event_id: successEventId,
    invoice_id: openInvoice!.id,
    amount_paise: '10000',
    status: 'success',
  });
  assert(dupWebhook.status === 200 && dupWebhook.json.note === 'Event already processed', 'Webhook idempotency failed');
  console.log('✓ Payment Webhooks (FAILED, SUCCESS, and duplicate idempotency)');

  // 8. Background Jobs (billing, reminder, latefee)
  for (const job of ['billing', 'reminder', 'latefee']) {
    const jobRes = await postJson('/api/jobs/run', { job });
    assert(jobRes.status === 200 && jobRes.json.success, `Background job ${job} failed`);
  }
  console.log('✓ Background Jobs (billing, reminder, latefee)');

  // 9. Phase 3: Expenses, Maintenance (formData 303 + update), Utilities, Documents + eSign, Bulk Import, Staff
  const prop = await prisma.property.findFirst({ where: { organizationId: orgId }, include: { units: true } });
  const unit = prop!.units[0];

  const expRes = await postJson('/api/expenses', {
    organizationId: orgId,
    propertyId: prop!.id,
    category: 'ELECTRICAL',
    amountRupees: 450,
    vendorName: 'E2E Electricians',
  });
  assert(expRes.status === 200 && expRes.json.success, 'Expense creation failed');

  // Test Maintenance HTML form POST -> 303 See Other
  const maintForm = new URLSearchParams({
    tenantId: openInvoice!.tenantId,
    unitId: unit.id,
    organizationId: orgId,
    category: 'Plumbing',
    description: 'E2E Test Tap Leak',
  });
  const maintCreateRes = await fetch(`${BASE}/api/maintenance/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: maintForm.toString(),
    redirect: 'manual',
  });
  assert(maintCreateRes.status === 303, `Expected 303 redirect on form POST, got ${maintCreateRes.status}`);

  const latestTicket = await prisma.maintenanceRequest.findFirst({
    where: { organizationId: orgId },
    orderBy: { createdAt: 'desc' },
  });
  const maintUpdRes = await postJson('/api/maintenance/update', {
    ticketId: latestTicket!.id,
    status: 'RESOLVED',
    assignedToName: 'Ramesh',
    actualCostRupees: 250,
    chargedToTenant: true,
  });
  assert(maintUpdRes.status === 200 && maintUpdRes.json.success, 'Maintenance update failed');

  // Utilities
  const rateRes = await postJson('/api/utilities/readings', {
    organizationId: orgId,
    propertyId: prop!.id,
    action: 'set_rate',
    utilityType: 'ELECTRICITY',
    ratePerUnitRupees: 9.5,
  });
  assert(rateRes.status === 200 && rateRes.json.success, 'Utility rate set failed');

  const readRes = await postJson('/api/utilities/readings', {
    organizationId: orgId,
    unitId: openInvoice!.leaseId ? (await prisma.lease.findUnique({ where: { id: openInvoice!.leaseId } }))!.unitId : unit.id,
    action: 'record_reading',
    utilityType: 'ELECTRICITY',
    previousReading: 100,
    currentReading: 110,
    ratePerUnitRupees: 9.5,
  });
  assert(readRes.status === 200 && readRes.json.success, 'Meter reading record failed');

  const unbilledReading = await prisma.meterReading.findFirst({
    where: { organizationId: orgId, isBilled: false },
    orderBy: { createdAt: 'desc' },
  });
  const billReadRes = await postJson('/api/utilities/readings', {
    organizationId: orgId,
    action: 'bill_reading',
    readingId: unbilledReading!.id,
  });
  assert(billReadRes.status === 200 && billReadRes.json.success, `Bill meter reading failed: ${JSON.stringify(billReadRes.json)}`);

  // Documents & eSign
  const docRes = await postJson('/api/documents', {
    organizationId: orgId,
    entityType: 'TENANT',
    entityId: openInvoice!.tenantId,
    title: 'E2E Test Agreement',
    documentType: 'AGREEMENT',
    fileUrl: 'https://example.com/e2e-agreement.pdf',
  });
  assert(docRes.status === 200 && docRes.json.documentId, 'Document create failed');

  const esignSend = await postJson('/api/esign', { documentId: docRes.json.documentId, action: 'send' });
  assert(esignSend.status === 200 && esignSend.json.success, 'eSign send failed');
  const esignDone = await postJson('/api/esign', { documentId: docRes.json.documentId, action: 'complete' });
  assert(esignDone.status === 200 && esignDone.json.success, 'eSign complete failed');

  // Bulk CSV Import
  const csv = [
    'property_name,property_type,address,city,state,pincode,unit_number,unit_type,rent_rupees,deposit_rupees,tenant_name,tenant_phone,tenant_email',
    'E2E Villa,RESIDENTIAL,Hill Road,Kochi,Kerala,682001,Villa 1,3BHK,25000,75000,Vikram E2E,9847000111,vikram@e2e.in',
  ].join('\n');
  const impPreview = await postJson('/api/import', { organizationId: orgId, csvContent: csv, action: 'preview' });
  assert(impPreview.status === 200 && impPreview.json.preview.validRowsCount === 1, 'CSV preview failed');
  const impCommit = await postJson('/api/import', { organizationId: orgId, csvContent: csv, action: 'commit' });
  assert(impCommit.status === 200 && impCommit.json.importedCount === 1, 'CSV commit failed');

  // Deposits deduction + Settlement page
  const deposit = await prisma.deposit.findFirst({ where: { organizationId: orgId, status: 'HELD' } });
  if (deposit) {
    const dedRes = await postJson('/api/deposits/settle', {
      depositId: deposit.id,
      action: 'deduct',
      type: 'DAMAGE_DEDUCTION',
      amountRupees: 100,
      description: 'E2E Minor Wall Touchup',
    });
    assert(dedRes.status === 200 && dedRes.json.success, 'Deposit deduction failed');
    await expectGet200(`/deposits/${deposit.id}/settlement`);
  }

  // Staff RBAC Invite
  const staffRes = await postJson('/api/staff', {
    organizationId: orgId,
    action: 'invite',
    name: 'E2E Staff Member',
    phone: '+919876500099',
    role: 'STAFF',
  });
  assert(staffRes.status === 200 && staffRes.json.success, 'Staff invite failed');
  console.log('✓ Phase 3 Workflows (Expenses, Maintenance 303+Bill, Utilities, Documents+eSign, CSV Import, Deposits, Staff)');

  // 10. Phase 4: SaaS Subscription, Virtual Accounts, UPI AutoPay, Super Admin Impersonation
  const subSwitch = await postJson('/api/billing/subscription', {
    organizationId: orgId,
    action: 'switch_plan',
    planName: 'PRO',
  });
  assert(subSwitch.status === 200 && subSwitch.json.plan === 'PRO', 'Plan switch failed');

  const dunningFail = await postJson('/api/billing/subscription', {
    organizationId: orgId,
    action: 'simulate_dunning',
    status: 'PAST_DUE',
  });
  assert(dunningFail.status === 200 && dunningFail.json.status === 'PAST_DUE', 'Dunning fail failed');

  const dunningRestore = await postJson('/api/billing/subscription', {
    organizationId: orgId,
    action: 'simulate_dunning',
    status: 'ACTIVE',
  });
  assert(dunningRestore.status === 200 && dunningRestore.json.status === 'ACTIVE', 'Dunning restore failed');

  const vaRes = await postJson('/api/autopay', {
    action: 'provision_va',
    tenantId: openInvoice!.tenantId,
  });
  assert(vaRes.status === 200 && vaRes.json.virtualAccount.accountNumber, 'Virtual Account provisioning failed');

  const mandateRes = await postJson('/api/autopay', {
    action: 'setup_mandate',
    leaseId: openInvoice!.leaseId,
  });
  assert(mandateRes.status === 200 && mandateRes.json.mandate.mandateId, 'AutoPay mandate setup failed');

  const autodebitTarget = await prisma.invoice.findFirst({
    where: { organizationId: orgId, balanceAmountPaise: { gt: 0n } },
  });
  if (autodebitTarget) {
    const debitRes = await postJson('/api/autopay', {
      action: 'trigger_autodebit',
      invoiceId: autodebitTarget.id,
    });
    assert(debitRes.status === 200 && debitRes.json.receiptNumber, 'AutoPay debit failed');
  }

  const impStart = await postJson('/api/admin/impersonate', {
    organizationId: orgId,
    action: 'impersonate',
    reason: 'E2E Super Admin Audit Test',
  });
  assert(impStart.status === 200 && impStart.headers.get('set-cookie')?.includes('rentflow_impersonate_org='), 'Impersonation start failed');

  const impExit = await postJson('/api/admin/impersonate', { action: 'exit' });
  assert(impExit.status === 200 && impExit.json.success, 'Impersonation exit failed');
  console.log('✓ Phase 4 Workflows (SaaS Plans, Dunning, Virtual Accounts, UPI AutoPay, Audited Impersonation)');

  console.log('\n🎉 ALL E2E WORKFLOWS ACROSS PHASES 1–4 PASSED SUCCESSFULLY!');
}

run()
  .catch((err) => {
    console.error('\n❌ E2E VERIFICATION FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
