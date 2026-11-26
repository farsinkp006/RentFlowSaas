import { jobQueue } from './pgboss.queue';
import { runDailyBillingJob } from './workers/billing.worker';
import { runDailyReminderJob } from './workers/reminder.worker';
import { runDailyLateFeeJob } from './workers/latefee.worker';

/**
 * Initializes workers and sets up daily cron jobs with pg-boss.
 */
export async function initializeScheduler() {
  try {
    await jobQueue.start();

    // Register job handlers
    await jobQueue.work('daily-billing-job', async () => {
      await runDailyBillingJob();
    });

    await jobQueue.work('daily-reminder-job', async () => {
      await runDailyReminderJob();
    });

    await jobQueue.work('daily-latefee-job', async () => {
      await runDailyLateFeeJob();
    });

    // Schedule cron runs in IST
    // 08:00 AM IST = 02:30 UTC
    await jobQueue.schedule('daily-billing-job', '30 2 * * *');

    // 10:00 AM IST = 04:30 UTC
    await jobQueue.schedule('daily-reminder-job', '30 4 * * *');

    // 00:01 AM IST = 18:31 UTC (previous day)
    await jobQueue.schedule('daily-latefee-job', '31 18 * * *');

    console.log('[SCHEDULER] All background workers & crons successfully registered.');
  } catch (err) {
    console.warn('[SCHEDULER] Background scheduler init warning:', err);
  }
}
