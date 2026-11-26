import { PrismaClient } from '@prisma/client';

function createPrismaClient() {
  const client = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    transactionOptions: {
      maxWait: 10000,
      timeout: 30000,
    },
  });

  // Automatically retry transient Neon serverless pooler drops (P1001, P1017, P2024, OS 10054)
  return client.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          const maxRetries = 2;
          for (let attempt = 0; attempt <= maxRetries; attempt++) {
            try {
              return await query(args);
            } catch (err: unknown) {
              const e = err as { code?: string; message?: string };
              const code = e?.code;
              const msg = String(e?.message || '');
              const isTransient =
                code === 'P1001' ||
                code === 'P1017' ||
                code === 'P2024' ||
                msg.includes('ConnectionReset') ||
                msg.includes('forcibly closed') ||
                msg.includes('Server has closed the connection');

              if (!isTransient || attempt === maxRetries) {
                throw err;
              }
              await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
            }
          }
        },
      },
    },
  });
}

export type ExtendedPrismaClient = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as unknown as { prisma: ExtendedPrismaClient | undefined };

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
