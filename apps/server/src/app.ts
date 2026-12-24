import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { ERROR_CODES } from "@twiggy/shared";
import { getEnv } from "./config/env.js";
import { checkDbConnection } from "./database/prisma.js";
import { requestContextMiddleware } from "./middleware/requestContext.js";
import { apiRateLimiter } from "./middleware/rateLimit.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { evalRouter } from "./modules/evaluation/eval.routes.js";
import { addressesRouter, profileRouter } from "./modules/users/profile.routes.js";
import { dishesRouter, restaurantsRouter } from "./modules/restaurants/catalog.routes.js";
import { cartRouter } from "./modules/carts/cart.routes.js";
import { ordersRouter } from "./modules/orders/order.routes.js";
import { chatRouter, conversationsRouter } from "./modules/agent/chat.routes.js";
import { groupsRouter } from "./modules/groups/group.routes.js";
import { voiceRouter } from "./modules/voice/voice.routes.js";
import { contextRouter } from "./modules/context/context.routes.js";
import { mcpRouter } from "./mcp/transport.js";

export function createApp(): Express {
  const env = getEnv();
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.WEB_APP_URL.split(",").map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(requestContextMiddleware);

  // Health & readiness probes
  app.get("/health", (_req, res) => {
    res.status(200).json({
      status: "ok",
      service: "twiggy-server",
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/ready", async (_req, res) => {
    try {
      await checkDbConnection();
      res.status(200).json({
        status: "ready",
        db: "connected",
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: "not_ready",
        db: "disconnected",
      });
    }
  });

  // Remote Streamable HTTP MCP Server endpoint
  app.use("/mcp", apiRateLimiter, mcpRouter);

  // Public evaluator contract endpoint
  app.use("/api/eval", evalRouter);

  // Rate-limited API routes
  app.use("/api", apiRateLimiter);
  app.use("/api/auth", authRouter);
  app.use("/api/profile", profileRouter);
  app.use("/api/addresses", addressesRouter);
  app.use("/api/restaurants", restaurantsRouter);
  app.use("/api/dishes", dishesRouter);
  app.use("/api/cart", cartRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/chat", chatRouter);
  app.use("/api/conversations", conversationsRouter);
  app.use("/api/voice", voiceRouter);
  app.use("/api/groups", groupsRouter);
  app.use("/api/recommendations", contextRouter);

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: ERROR_CODES.INVALID_INPUT,
        message: "Route not found.",
      },
    });
  });

  app.use(errorHandler);
  return app;
}
