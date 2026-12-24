import { Router, type Router as ExpressRouter } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { getContextualRecommendations } from "./context.service.js";

export const contextRouter: ExpressRouter = Router();

contextRouter.get("/context", requireAuth, async (req, res, next) => {
  try {
    const result = await getContextualRecommendations(req.auth!.userId, req.query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});
