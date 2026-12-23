import { Router, type Router as ExpressRouter } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { addToCart, clearCart, removeFromCart, updateCartItem, viewCart } from "./cart.service.js";

export const cartRouter: ExpressRouter = Router();

cartRouter.use(requireAuth);

cartRouter.get("/", async (req, res) => {
  const cart = await viewCart(req.auth!.userId);
  res.status(200).json({ cart });
});

cartRouter.post("/items", async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const normalized = {
    dish_id: body.dish_id ?? body.dishId,
    quantity: body.quantity,
    replace_cart_if_different_restaurant:
      body.replace_cart_if_different_restaurant ?? body.replaceCartIfDifferentRestaurant,
  };
  const cart = await addToCart(req.auth!.userId, normalized);
  res.status(200).json({ cart });
});

cartRouter.patch("/items/:itemId", async (req, res) => {
  const cart = await updateCartItem(req.auth!.userId, String(req.params.itemId), req.body);
  res.status(200).json({ cart });
});

cartRouter.delete("/items/:itemId", async (req, res) => {
  const cart = await removeFromCart(req.auth!.userId, String(req.params.itemId));
  res.status(200).json({ cart });
});

cartRouter.delete("/", async (req, res) => {
  const cart = await clearCart(req.auth!.userId);
  res.status(200).json({ cart });
});
