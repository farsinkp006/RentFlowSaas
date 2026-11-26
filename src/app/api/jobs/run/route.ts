import { NextRequest, NextResponse } from 'next/server';
import { parseRequestBody } from '../../../../lib/http/parse-body';
import { runDailyBillingJob } from '../../../../jobs/workers/billing.worker';
import { runDailyReminderJob } from '../../../../jobs/workers/reminder.worker';
import { runDailyLateFeeJob } from '../../../../jobs/workers/latefee.worker';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { job, redirect_to } = data;

    if (job === 'billing') {
      await runDailyBillingJob(new Date());
    } else if (job === 'reminder') {
      await runDailyReminderJob(new Date());
    } else if (job === 'latefee') {
      await runDailyLateFeeJob(new Date());
    } else {
      return NextResponse.json({ error: 'Unknown job type. Use billing | reminder | latefee' }, { status: 400 });
    }

    if (isFormSubmission) {
      const dest = redirect_to || '/dev/simulator';
      return NextResponse.redirect(new URL(`${dest}?job=${job}&status=completed`, req.url), { status: 303 });
    }

    return NextResponse.json({ success: true, job, executedAt: new Date().toISOString() });
  } catch (error: any) {
    console.error('Job trigger error:', error);
    return NextResponse.json({ error: error.message || 'Job execution failed' }, { status: 500 });
  }
}
