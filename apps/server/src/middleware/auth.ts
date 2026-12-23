import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";
import type { TokenKind } from "@prisma/client";
import { AppError, ERROR_CODES } from "@twiggy/shared";
import { getEnv } from "../config/env.js";
import { getPrisma } from "../database/prisma.js";
import { logger } from "../utils/logger.js";

export interface AuthenticatedContext {
  userId: string;
  jti: string;
  tokenKind: TokenKind;
  isEvalUser: boolean;
}

export const SESSION_COOKIE_NAME = "twiggy_session";

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(getEnv().JWT_SECRET);
}

export async function issueJwtForUser(params: {
  userId: string;
  tokenKind: TokenKind;
  isEvalUser: boolean;
  ttlSeconds?: number;
}): Promise<{ token: string; jti: string; expiresAt: Date }> {
  const prisma = getPrisma();
  const ttl = params.ttlSeconds ?? (params.tokenKind === "eval" ? 24 * 3600 : 7 * 24 * 3600);
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + ttl * 1000);

  await prisma.authSession.create({
    data: {
      userId: params.userId,
      jti,
      tokenKind: params.tokenKind,
      expiresAt,
    },
  });

  const token = await new SignJWT({
    kind: params.tokenKind,
    eval: params.isEvalUser,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(params.userId)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(getSecretKey());

  return { token, jti, expiresAt };
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string") {
    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0]?.toLowerCase() !== "bearer" || !parts[1]) {
      throw new AppError(
        ERROR_CODES.UNAUTHENTICATED,
        "Malformed Authorization header. Expected 'Bearer <token>'.",
        401,
      );
    }
    return parts[1];
  }

  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  return null;
}

export async function authenticateBearerToken(token: string): Promise<AuthenticatedContext> {
  let payload: { sub?: string; jti?: string; kind?: string; eval?: boolean };
  try {
    const verified = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    payload = verified.payload as typeof payload;
  } catch {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, "Invalid or expired bearer token.", 401);
  }

  if (!payload.sub || !payload.jti) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, "Token missing required claims.", 401);
  }

  const prisma = getPrisma();
  const session = await prisma.authSession.findUnique({
    where: { jti: payload.jti },
    include: { user: { select: { id: true, isEvalUser: true } } },
  });

  if (
    !session ||
    session.userId !== payload.sub ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= Date.now()
  ) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, "Session is expired or revoked.", 401);
  }

  return {
    userId: session.user.id,
    jti: session.jti,
    tokenKind: session.tokenKind,
    isEvalUser: session.user.isEvalUser,
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractToken(req);
    if (!token) {
      throw new AppError(ERROR_CODES.UNAUTHENTICATED, "Authentication token is required.", 401);
    }
    req.auth = await authenticateBearerToken(token);
    res.locals.mcpBearerToken = token;
    next();
  } catch (err) {
    logger.warn({
      requestId: req.requestId,
      event: "auth_failure",
      path: req.path,
      reason: err instanceof Error ? err.message : "unknown",
    });
    next(err);
  }
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractToken(req);
    if (token) {
      req.auth = await authenticateBearerToken(token);
    }
    next();
  } catch (err) {
    next(err);
  }
}
