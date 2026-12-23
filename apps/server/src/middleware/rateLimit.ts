import rateLimit from "express-rate-limit";
import { ERROR_CODES } from "@twiggy/shared";

function makeRateLimitHandler(message: string) {
  return (_req: unknown, res: { status: (s: number) => { json: (b: unknown) => void } }) => {
    res.status(429).json({
      error: {
        code: ERROR_CODES.RATE_LIMITED,
        message,
      },
    });
  };
}

export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === "test" ? 1000 : 25,
  standardHeaders: true,
  legacyHeaders: false,
  handler: makeRateLimitHandler("Too many authentication attempts. Please try again shortly."),
});

export const evalTokenRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === "test" ? 2000 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  handler: makeRateLimitHandler("Too many evaluation token requests. Please slow down."),
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === "test" ? 5000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: makeRateLimitHandler("Too many API requests. Please slow down."),
});
