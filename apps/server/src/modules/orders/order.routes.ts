import { Router, type Router as ExpressRouter } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { previewOrder } from "../confirmations/confirmation.service.js";
import { cancelOrder, getOrderHistory, placeOrder, trackOrder } from "./order.service.js";

export const ordersRouter: ExpressRouter = Router();

ordersRouter.use(requireAuth);

ordersRouter.post("/preview", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const normalized = {
    address_id: body.address_id ?? body.addressId,
    max_budget_rupees: body.max_budget_rupees ?? body.maxBudgetRupees,
  };
  const preview = await previewOrder(req.auth!.userId, normalized);
  res.status(200).json(preview);
});

ordersRouter.post("/", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const normalized = {
    confirmation_id: body.confirmation_id ?? body.confirmationToken,
    high_value_confirmed: body.high_value_confirmed ?? body.highValueConfirmed ?? false,
  };
  const order = await placeOrder(req.auth!.userId, normalized);
  res.status(201).json({ order });
});

ordersRouter.get("/", async (req, res) => {
  const limit = req.query.limit ? Number(req.query.limit) : 20;
  const history = await getOrderHistory(req.auth!.userId, limit);
  res.status(200).json(history);
});

ordersRouter.get("/:orderId", async (req, res) => {
  const order = await trackOrder(req.auth!.userId, String(req.params.orderId));
  res.status(200).json({ order });
});

ordersRouter.get("/:orderId/status", async (req, res) => {
  const order = await trackOrder(req.auth!.userId, String(req.params.orderId));
  res.status(200).json({ order });
});

ordersRouter.get("/:orderId/stream", async (req, res) => {
  const orderId = String(req.params.orderId);
  const userId = req.auth!.userId;

  // Validate initial ownership before starting SSE stream
  const initial = await trackOrder(userId, orderId);

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const sendEvent = (data: unknown) => {
    res.write(`event: order_status\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent(initial);

  if (initial.status === "DELIVERED" || initial.status === "CANCELLED") {
    res.end();
    return;
  }

  let lastStatus: string = initial.status;
  const timer = setInterval(async () => {
    try {
      const latest = await trackOrder(userId, orderId);
      if (latest.status !== lastStatus) {
        lastStatus = latest.status;
        sendEvent(latest);
      }
      if (latest.status === "DELIVERED" || latest.status === "CANCELLED") {
        clearInterval(timer);
        res.end();
      }
    } catch {
      clearInterval(timer);
      res.end();
    }
  }, 5000);

  req.on("close", () => {
    clearInterval(timer);
  });
});

ordersRouter.post("/:orderId/cancel", async (req, res) => {
  const result = await cancelOrder(req.auth!.userId, String(req.params.orderId), req.body);
  res.status(200).json(result);
});
