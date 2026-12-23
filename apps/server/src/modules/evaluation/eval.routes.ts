import { Router, type Router as ExpressRouter } from "express";
import { evalTokenRateLimiter } from "../../middleware/rateLimit.js";
import { createEvalTokenUser } from "./eval.service.js";

export const evalRouter: ExpressRouter = Router();

evalRouter.post("/token", evalTokenRateLimiter, async (req, res) => {
  const result = await createEvalTokenUser(req.body);
  res.status(200).json(result);
});
