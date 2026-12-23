import { Router, type Router as ExpressRouter } from "express";
import { optionalAuth } from "../../middleware/auth.js";
import { getDishById, getMenu, searchDishes, searchRestaurants } from "./catalog.service.js";

export const restaurantsRouter: ExpressRouter = Router();
export const dishesRouter: ExpressRouter = Router();

restaurantsRouter.use(optionalAuth);
dishesRouter.use(optionalAuth);

restaurantsRouter.get("/", async (req, res) => {
  const result = await searchRestaurants(req.query, req.auth?.userId);
  res.status(200).json(result);
});

restaurantsRouter.get("/:restaurantId", async (req, res) => {
  const result = await getMenu(
    { ...req.query, restaurantId: String(req.params.restaurantId) },
    req.auth?.userId,
  );
  res.status(200).json(result);
});

restaurantsRouter.get("/:restaurantId/menu", async (req, res) => {
  const result = await getMenu(
    { ...req.query, restaurantId: String(req.params.restaurantId) },
    req.auth?.userId,
  );
  res.status(200).json(result);
});

dishesRouter.get("/search", async (req, res) => {
  const result = await searchDishes(req.query, req.auth?.userId);
  res.status(200).json(result);
});

dishesRouter.get("/:dishId", async (req, res) => {
  const dish = await getDishById(String(req.params.dishId), req.auth?.userId);
  res.status(200).json({ dish });
});
