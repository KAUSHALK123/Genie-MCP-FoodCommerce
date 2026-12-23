import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { getEnv } from "../config/env.js";

let pool: Pool | null = null;
let prismaClient: PrismaClient | null = null;

export function getPrisma(): PrismaClient {
  if (prismaClient) {
    return prismaClient;
  }
  const env = getEnv();
  pool = new Pool({
    connectionString: env.ACTIVE_DATABASE_URL,
    max: 10,
  });
  const adapter = new PrismaPg(pool);
  prismaClient = new PrismaClient({ adapter });
  return prismaClient;
}

export async function checkDbConnection(): Promise<boolean> {
  const prisma = getPrisma();
  await prisma.$queryRaw`SELECT 1`;
  return true;
}

export async function disconnectPrisma(): Promise<void> {
  if (prismaClient) {
    await prismaClient.$disconnect();
    prismaClient = null;
  }
  if (pool) {
    await pool.end();
    pool = null;
  }
}
