import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { defineConfig } from "prisma/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const isTestTarget = process.env.PRISMA_TARGET === "test";
const migrationUrl = isTestTarget
  ? process.env.TEST_DIRECT_DATABASE_URL || process.env.TEST_DATABASE_URL
  : process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;

if (!migrationUrl) {
  throw new Error(
    isTestTarget
      ? "Missing TEST_DIRECT_DATABASE_URL / TEST_DATABASE_URL in .env"
      : "Missing DIRECT_DATABASE_URL / DATABASE_URL in .env",
  );
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: migrationUrl,
  },
});
