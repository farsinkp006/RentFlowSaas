export interface JobOptions {
  startAfter?: number; // seconds
  singletonKey?: string; // idempotency key for jobs
  retryLimit?: number;
  expireInSeconds?: number;
}

export interface IJobQueue {
  start(): Promise<void>;
  stop(): Promise<void>;
  send(name: string, data: object, options?: JobOptions): Promise<string | null>;
  work(name: string, handler: (job: { id: string; data: any }) => Promise<void>): Promise<void>;
  schedule(name: string, cronExpression: string, data?: object): Promise<void>;
}
