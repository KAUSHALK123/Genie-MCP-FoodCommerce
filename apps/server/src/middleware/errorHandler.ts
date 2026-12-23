import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError, ERROR_CODES } from "@twiggy/shared";
import { logger } from "../utils/logger.js";

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: ERROR_CODES.INVALID_INPUT,
        message: "Request validation failed.",
        details: {
          issues: err.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
      },
    });
    return;
  }

  // Handle malformed JSON payloads from express.json()
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({
      error: {
        code: ERROR_CODES.INVALID_INPUT,
        message: "Malformed JSON payload.",
      },
    });
    return;
  }

  // Payload too large
  if (
    typeof err === "object" &&
    err !== null &&
    "type" in err &&
    (err as { type?: string }).type === "entity.too.large"
  ) {
    res.status(413).json({
      error: {
        code: ERROR_CODES.INVALID_INPUT,
        message: "Request body exceeds maximum allowed size.",
      },
    });
    return;
  }

  logger.error({
    requestId: req.requestId,
    err: err instanceof Error ? { name: err.name, message: err.message } : String(err),
  });

  res.status(500).json({
    error: {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: "An unexpected internal error occurred.",
    },
  });
}
