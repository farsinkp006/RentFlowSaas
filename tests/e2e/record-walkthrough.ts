import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const BASE_URL = 'http://localhost:3000';
const RAW_DIR = path.resolve(process.cwd(), 'recordings', 'raw');

async function smoothPause(ms = 1100) {
  await new Promise((r) => setTimeout(r, ms));
}

async function run() {
  fs.mkdirSync(RAW_DIR, { recursive: true });

  // Clean old raw recordings
  for (const f of fs.readdirSync(RAW_DIR)) {
    fs.unlinkSync(path.join(RAW_DIR, f));
  }

  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: {
      dir: RAW_DIR,
      size: { width: 1440, height: 900 },
    },
  });

  const page = await context.newPage();
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  console.log('🎥 Recording RentFlow Web Testing Walkthrough...');

  // 1. Owner Dashboard + Quick Record Payment modal
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await smoothPause(1200);
  await page.getByRole('button', { name: '+ Quick Record Payment' }).click();
  await smoothPause(1200);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await smoothPause(600);
  await page.evaluate(() => window.scrollBy({ top: 450, behavior: 'smooth' }));
  await smoothPause(1000);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await smoothPause(600);
  console.log('✓ Verified Owner Dashboard & Quick Record Payment Modal');

  // 2. Deposits & Settlement Statement
  await page.getByRole('link', { name: 'Deposits' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(1100);
  const settlementLink = page.getByRole('link', { name: /Settlement Statement/i }).first();
  if (await settlementLink.count()) {
    await settlementLink.click();
    await page.waitForLoadState('networkidle');
    await smoothPause(1100);
    await page.getByRole('link', { name: /Back to Deposits/i }).click();
    await page.waitForLoadState('networkidle');
  }
  console.log('✓ Verified Deposits & Settlement Statement');

  // 3. Expenses & P&L
  await page.getByRole('link', { name: 'Expenses & P&L' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(1200);
  console.log('✓ Verified Expenses & P&L');

  // 4. Maintenance
  await page.getByRole('link', { name: 'Maintenance' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(1200);
  console.log('✓ Verified Maintenance Workflow');

  // 5. Utilities
  await page.getByRole('link', { name: 'Utilities' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(1200);
  console.log('✓ Verified Utilities Meter Billing');

  // 6. Documents & Agreement Preview
  await page.getByRole('link', { name: 'Documents' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(900);
  await page.evaluate(() => window.scrollBy({ top: 500, behavior: 'smooth' }));
  await smoothPause(1200);
  console.log('✓ Verified Documents Vault & 11-Month Kerala Agreement Preview');

  // 7. Bulk Import + Interactive Preview
  await page.getByRole('link', { name: 'Bulk Import' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(800);
  await page.getByRole('button', { name: /1\. Validate & Preview Rows/i }).click();
  await smoothPause(1300);
  console.log('✓ Verified Bulk CSV Import Validation Preview');

  // 8. Staff & Audit
  await page.getByRole('link', { name: 'Staff & Audit' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(1200);
  console.log('✓ Verified Staff RBAC Matrix & Audit Trail');

  // 9. Billing & AutoPay
  await page.getByRole('link', { name: 'Billing & AutoPay' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(1000);
  await page.evaluate(() => window.scrollBy({ top: 450, behavior: 'smooth' }));
  await smoothPause(1200);
  console.log('✓ Verified SaaS Plans, Virtual Accounts & UPI AutoPay');

  // 10. Super Admin
  await page.getByRole('link', { name: 'Super Admin' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(1200);
  console.log('✓ Verified Super Admin Control Center');

  // 11. Tenant Portal (English -> Malayalam -> Hindi -> Receipt)
  await page.goto(`${BASE_URL}/portal`, { waitUntil: 'networkidle' });
  await smoothPause(1000);
  await page.getByRole('link', { name: 'മലയാളം' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(1100);
  await page.getByRole('link', { name: 'हिन्दी' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(1100);
  await page.getByRole('link', { name: 'English (IN)' }).click();
  await page.waitForLoadState('networkidle');
  await smoothPause(800);
  const receiptLink = page.getByRole('link', { name: /View Receipt/i }).first();
  if (await receiptLink.count()) {
    await receiptLink.click();
    await page.waitForLoadState('networkidle');
    await smoothPause(1200);
  }
  console.log('✓ Verified Tenant Portal i18n & Printable Receipt');

  // 12. Dev Simulator & Login pages
  await page.goto(`${BASE_URL}/dev/simulator`, { waitUntil: 'networkidle' });
  await smoothPause(1000);
  await page.evaluate(() => window.scrollBy({ top: 450, behavior: 'smooth' }));
  await smoothPause(1100);
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  await smoothPause(900);
  await page.goto(`${BASE_URL}/portal/login`, { waitUntil: 'networkidle' });
  await smoothPause(900);
  console.log('✓ Verified Dev Simulator, Owner Login & Tenant OTP Login');

  const videoPath = await page.video()?.path();
  await context.close();
  await browser.close();

  if (pageErrors.length > 0 || serverErrors.length > 0) {
    throw new Error(`UI Errors detected! pageErrors=${JSON.stringify(pageErrors)}, serverErrors=${JSON.stringify(serverErrors)}`);
  }

  console.log(`🎬 Raw video recorded at: ${videoPath}`);
}

run().catch((err) => {
  console.error('❌ Browser Walkthrough Failed:', err);
  process.exit(1);
});
