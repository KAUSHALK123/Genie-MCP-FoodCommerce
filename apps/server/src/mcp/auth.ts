import type { NextFunction, Request, Response } from "express";
import { AppError, ERROR_CODES } from "@twiggy/shared";
import { getEnv } from "../config/env.js";
import { authenticateBearerToken, type AuthenticatedContext } from "../middleware/auth.js";
import { logger } from "../utils/logger.js";

function getAllowedMcpOrigins(): Set<string> {
  const env = getEnv();
  const origins = new Set<string>([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:6274",
    "http://127.0.0.1:6274",
  ]);
  for (const raw of env.WEB_APP_URL.split(",")) {
    const trimmed = raw.trim();
    if (trimmed) origins.add(trimmed);
  }
  if (process.env.MCP_ALLOWED_ORIGINS) {
    for (const raw of process.env.MCP_ALLOWED_ORIGINS.split(",")) {
      const trimmed = raw.trim();
      if (trimmed) origins.add(trimmed);
    }
  }
  return origins;
}

export function validateMcpOrigin(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin !== undefined) {
    const allowed = getAllowedMcpOrigins();
    if (!allowed.has(origin)) {
      logger.warn({
        requestId: req.requestId,
        event: "mcp_origin_rejected",
        origin,
      });
      res.status(403).json({
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: `Origin '${origin}' is not allowed to access /mcp.`,
        },
        id: null,
      });
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  res.setHeader("Access-Control-Allow-Methods", "POST, GET, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Accept, Mcp-Session-Id, Last-Event-ID, MCP-Protocol-Version",
  );
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  next();
}

export async function requireMcpBearerAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== "string") {
      res.setHeader("WWW-Authenticate", "Bearer");
      res.status(401).json({
        error: {
          code: ERROR_CODES.UNAUTHENTICATED,
          message: "Authorization: Bearer <token> header is required for /mcp.",
        },
      });
      return;
    }

    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0]?.toLowerCase() !== "bearer" || !parts[1]) {
      res.setHeader("WWW-Authenticate", "Bearer");
      res.status(401).json({
        error: {
          code: ERROR_CODES.UNAUTHENTICATED,
          message: "Malformed Authorization header. Expected 'Bearer <token>'.",
        },
      });
      return;
    }

    const ctx: AuthenticatedContext = await authenticateBearerToken(parts[1]);
    res.locals.mcpAuth = ctx;
    next();
  } catch (err) {
    logger.warn({
      requestId: req.requestId,
      event: "mcp_auth_failure",
      reason: err instanceof Error ? err.message : "unknown",
    });

    if (err instanceof AppError) {
      res.setHeader("WWW-Authenticate", "Bearer");
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
        },
      });
      return;
    }

    res.status(401).json({
      error: {
        code: ERROR_CODES.UNAUTHENTICATED,
        message: "Authentication failed.",
      },
    });
  }
}
