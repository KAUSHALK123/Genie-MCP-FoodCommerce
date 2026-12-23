import pino from "pino";

export const logger = pino({
  level: process.env.NODE_ENV === "test" ? "silent" : process.env.LOG_LEVEL || "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "headers.authorization",
      "headers.cookie",
      "password",
      "passwordHash",
      "token",
      "jwt",
      "JWT_SECRET",
      "DATABASE_URL",
      "TEST_DATABASE_URL",
    ],
    censor: "[REDACTED]",
  },
});
