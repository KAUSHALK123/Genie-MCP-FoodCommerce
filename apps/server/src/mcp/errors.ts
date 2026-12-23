import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { ZodError } from "zod";
import { AppError, ERROR_CODES } from "@twiggy/shared";

export interface McpStructuredErrorPayload extends Record<string, unknown> {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export function toMcpErrorResult(err: unknown): {
  result: CallToolResult;
  errorCode: string;
} {
  let payload: McpStructuredErrorPayload;

  if (err instanceof AppError) {
    payload = {
      ok: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    };
  } else if (err instanceof ZodError) {
    payload = {
      ok: false,
      error: {
        code: ERROR_CODES.INVALID_INPUT,
        message: "Invalid tool arguments.",
        details: {
          issues: err.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
      },
    };
  } else {
    payload = {
      ok: false,
      error: {
        code: ERROR_CODES.INTERNAL_ERROR,
        message: "An unexpected internal error occurred while executing the tool.",
      },
    };
  }

  return {
    errorCode: payload.error.code,
    result: {
      isError: true,
      content: [{ type: "text", text: JSON.stringify(payload) }],
    },
  };
}

export function toMcpSuccessResult<T extends Record<string, unknown>>(payload: T): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}
