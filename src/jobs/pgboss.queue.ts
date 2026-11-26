import PgBoss from 'pg-boss';
import { IJobQueue, JobOptions } from './job.interface';

class PgBossQueue implements IJobQueue {
  private boss: PgBoss | null = null;
  private isStarted = false;

  private getBoss(): PgBoss {
    if (!this.boss) {
      const connectionString = process.env.DATABASE_URL || '';
      this.boss = new PgBoss({
        connectionString,
        // Disable ssl rejection for hosted poolers like Neon
        ssl: { rejectUnauthorized: false },
        schema: 'pgboss',
      });
    }
    return this.boss;
  }

  async start(): Promise<void> {
    if (this.isStarted) return;
    const boss = this.getBoss();
    await boss.start();
    this.isStarted = true;
    console.log('[pg-boss] Background queue initialized on PostgreSQL');
  }

  async stop(): Promise<void> {
    if (!this.isStarted || !this.boss) return;
    await this.boss.stop();
    this.isStarted = false;
  }

  async send(name: string, data: object, options?: JobOptions): Promise<string | null> {
    const boss = this.getBoss();
    if (!this.isStarted) await this.start();

    return boss.send(name, data, {
      startAfter: options?.startAfter,
      singletonKey: options?.singletonKey,
      retryLimit: options?.retryLimit ?? 3,
      expireInSeconds: options?.expireInSeconds ?? 600,
    });
  }

  async work(name: string, handler: (job: { id: string; data: any }) => Promise<void>): Promise<void> {
    const boss = this.getBoss();
    if (!this.isStarted) await this.start();

    await boss.work(name, async (jobs: any) => {
      // pg-boss can pass an array or single job
      const list = Array.isArray(jobs) ? jobs : [jobs];
      for (const j of list) {
        await handler({ id: j.id, data: j.data });
      }
    });
  }

  async schedule(name: string, cronExpression: string, data?: object): Promise<void> {
    const boss = this.getBoss();
    if (!this.isStarted) await this.start();

    await boss.schedule(name, cronExpression, data || {});
    console.log(`[pg-boss] Scheduled recurring job '${name}' with cron: ${cronExpression}`);
  }
}

export const jobQueue: IJobQueue = new PgBossQueue();
