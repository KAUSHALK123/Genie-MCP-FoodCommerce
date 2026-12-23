import { getEnv } from "./config/env.js";
import { checkDbConnection, disconnectPrisma } from "./database/prisma.js";
import { createApp } from "./app.js";
import { setLoopbackMcpUrl } from "./modules/agent/mcpClient.js";
import { logger } from "./utils/logger.js";

async function start(): Promise<void> {
  const env = getEnv();
  await checkDbConnection();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    setLoopbackMcpUrl(`http://127.0.0.1:${env.PORT}/mcp`);
    logger.info({ port: env.PORT, env: env.NODE_ENV }, "Twiggy Commerce Server listening");
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Graceful shutdown initiated");
    setLoopbackMcpUrl(null);
    server.close(async () => {
      await disconnectPrisma();
      logger.info("Server and database connections closed cleanly");
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

start().catch(async (err) => {
  logger.error({ err }, "Failed to start server");
  await disconnectPrisma();
  process.exit(1);
});
