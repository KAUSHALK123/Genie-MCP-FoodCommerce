import { Router, type Router as ExpressRouter } from "express";
import { getEnv } from "../../config/env.js";
import { requireAuth, SESSION_COOKIE_NAME } from "../../middleware/auth.js";
import { authRateLimiter } from "../../middleware/rateLimit.js";
import { getAuthenticatedMe, loginUser, logoutSession, signupUser } from "./auth.service.js";

export const authRouter: ExpressRouter = Router();

function setSessionCookie(res: import("express").Response, token: string): void {
  const isProd = getEnv().NODE_ENV === "production";
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

authRouter.post("/signup", authRateLimiter, async (req, res) => {
  const result = await signupUser(req.body);
  setSessionCookie(res, result.token);
  res.status(201).json(result);
});

authRouter.post("/login", authRateLimiter, async (req, res) => {
  const result = await loginUser(req.body);
  setSessionCookie(res, result.token);
  res.status(200).json(result);
});

authRouter.post("/logout", requireAuth, async (req, res) => {
  await logoutSession(req.auth!.jti);
  res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
  res.status(200).json({ ok: true });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const me = await getAuthenticatedMe(req.auth!.userId);
  res.status(200).json(me);
});
