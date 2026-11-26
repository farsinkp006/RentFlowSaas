import { prisma } from '../../lib/db/prisma';
import { getNotificationProvider, interpolateTemplate } from '../../modules/notifications/notification.factory';
import { NotificationChannel, NotificationTrigger } from '@prisma/client';
import { getAppUrl } from '@/lib/config/app-url';

/**
 * Daily reminder job that evaluates upcoming and overdue dues against organization reminder rules.
 */
export async function runDailyReminderJob(targetDate: Date = new Date()) {
  console.log('[REMINDER WORKER] Running daily reminder evaluations...');

  const activeInvoices = await prisma.invoice.findMany({
    where: {
      status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
      balanceAmountPaise: { gt: 0n },
    },
    include: {
      organization: { include: { reminderRules: { where: { isActive: true } } } },
      tenant: true,
      lease: { include: { unit: true } },
    },
  });

  const nowUtc = Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth(), targetDate.getUTCDate());

  for (const inv of activeInvoices) {
    const dueUtc = Date.UTC(inv.dueDate.getUTCFullYear(), inv.dueDate.getUTCMonth(), inv.dueDate.getUTCDate());
    const daysOffset = Math.floor((nowUtc - dueUtc) / (1000 * 60 * 60 * 24)); // negative = before due date, 0 = due date, positive = overdue

    // Check if there is an active reminder rule matching this daysOffset
    const matchedRule = inv.organization.reminderRules.find((r) => r.daysOffset === daysOffset);

    // If no custom rules configured, use sensible defaults: -3 (before), 0 (due date), 3 (overdue)
    const shouldSend = matchedRule || daysOffset === -3 || daysOffset === 0 || daysOffset === 3;

    if (!shouldSend) continue;

    const channel = matchedRule?.channel || NotificationChannel.WHATSAPP;
    const provider = getNotificationProvider(channel);

    let template = 'Dear {tenant_name}, this is a gentle reminder that rent of ₹{amount} for {unit} is due on {due_date}. Pay via UPI: {payment_link}';
    let trigger: NotificationTrigger = NotificationTrigger.UPCOMING_DUE;

    if (daysOffset === 0) {
      template = 'Dear {tenant_name}, your rent of ₹{amount} for {unit} is due TODAY ({due_date}). Please pay promptly via UPI: {payment_link}';
      trigger = NotificationTrigger.DUE_DATE;
    } else if (daysOffset > 0) {
      template = 'OVERDUE NOTICE: Dear {tenant_name}, rent of ₹{amount} for {unit} was due on {due_date} ({days_overdue} days ago). Please settle immediately: {payment_link}';
      trigger = NotificationTrigger.OVERDUE_REMINDER;
    }

    const formattedAmount = (Number(inv.balanceAmountPaise) / 100).toLocaleString('en-IN');
    const msg = interpolateTemplate(template, {
      tenant_name: inv.tenant.fullName,
      amount: formattedAmount,
      unit: inv.lease.unit.unitNumber,
      due_date: inv.dueDate.toLocaleDateString('en-IN'),
      days_overdue: daysOffset,
      payment_link: inv.paymentLinkUrl || `${getAppUrl()}/portal`,
    });

    await provider.send({
      organizationId: inv.organizationId,
      tenantId: inv.tenantId,
      channel,
      trigger,
      recipient: inv.tenant.whatsappNumber || inv.tenant.phone,
      messageBody: msg,
    });
  }
}
