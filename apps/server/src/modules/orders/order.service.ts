import crypto from "node:crypto";
import { type OrderStatus, Prisma } from "@prisma/client";
import {
  AppError,
  CANCELLABLE_ORDER_STATUSES,
  cancelOrderSchema,
  DELIVERY_FEE_PAISE,
  type DietType,
  ERROR_CODES,
  HIGH_VALUE_THRESHOLD_PAISE,
  placeOrderSchema,
  requiresHighValueConfirmation,
  type VegType,
} from "@twiggy/shared";
import { calculateOrderEta } from "@twiggy/shared";
import { getEnv } from "../../config/env.js";
import { getPrisma } from "../../database/prisma.js";
import {
  computeCartSnapshotHash,
  validateCartItemsSafety,
} from "../guardrails/guardrail.service.js";
import { computeLifecycleTargets, syncOrderLifecycle } from "./simulator.js";
import { logger } from "../../utils/logger.js";

function generateOrderId(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randPart = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `ORD-${datePart}-${randPart}`;
}

export async function placeOrder(userId: string, rawInput: unknown) {
  const input = placeOrderSchema.parse(rawInput);
  const prisma = getPrisma();
  const env = getEnv();

  const order = await prisma.$transaction(async (tx) => {
    // 1. Atomically lock & claim confirmation row if active, owned, unexpired, unused
    const claimed = await tx.$executeRaw(
      Prisma.sql`
        UPDATE order_confirmations
        SET status = 'CONSUMED', used_at = NOW()
        WHERE confirmation_token = ${input.confirmation_id}
          AND user_id = ${userId}::uuid
          AND status = 'ACTIVE'
          AND used_at IS NULL
          AND expires_at > NOW()
      `,
    );

    const confirmation = await tx.orderConfirmation.findUnique({
      where: { confirmationToken: input.confirmation_id },
    });

    if (claimed === 0) {
      if (!confirmation || confirmation.userId !== userId) {
        logger.warn({ userId, event: "confirmation_invalid_or_cross_user" });
        throw new AppError(
          ERROR_CODES.CONFIRMATION_INVALID,
          "Invalid or unauthorized confirmation ID.",
          400,
        );
      }
      if (confirmation.usedAt !== null || confirmation.status === "CONSUMED") {
        logger.warn({ userId, event: "confirmation_replay_blocked" });
        throw new AppError(
          ERROR_CODES.CONFIRMATION_ALREADY_USED,
          "This confirmation ID has already been used.",
          409,
        );
      }
      if (confirmation.status === "INVALIDATED") {
        throw new AppError(
          ERROR_CODES.CART_CHANGED,
          "Your cart, address, or profile changed after preview. Please preview again.",
          409,
        );
      }
      if (confirmation.expiresAt.getTime() <= Date.now() || confirmation.status === "EXPIRED") {
        await tx.orderConfirmation.update({
          where: { id: confirmation.id },
          data: { status: "EXPIRED" },
        });
        throw new AppError(
          ERROR_CODES.CONFIRMATION_EXPIRED,
          "Confirmation ID has expired. Please preview your order again.",
          409,
        );
      }
      throw new AppError(ERROR_CODES.CONFIRMATION_INVALID, "Confirmation cannot be used.", 400);
    }

    if (!confirmation) {
      throw new AppError(ERROR_CODES.CONFIRMATION_INVALID, "Confirmation not found.", 400);
    }

    // 2. Load authoritative user profile, address, and cart inside TX
    const user = await tx.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        cart: {
          include: {
            restaurant: true,
            items: { include: { dish: true }, orderBy: { createdAt: "asc" } },
          },
        },
      },
    });

    if (!user || !user.profile) {
      throw new AppError(ERROR_CODES.USER_NOT_FOUND, "User profile not found.", 404);
    }

    const cart = user.cart;
    if (!cart || cart.items.length === 0 || !cart.restaurant) {
      throw new AppError(ERROR_CODES.EMPTY_CART, "Cannot place an order with an empty cart.", 400);
    }

    const address = await tx.userAddress.findUnique({
      where: { id: confirmation.addressId },
    });
    if (!address || address.userId !== userId) {
      throw new AppError(
        ERROR_CODES.ADDRESS_NOT_FOUND,
        "Delivery address from preview is no longer available.",
        400,
      );
    }

    // 3. Revalidate cart version and snapshot hash
    if (
      cart.id !== confirmation.cartId ||
      cart.version !== confirmation.cartVersion ||
      cart.restaurant.id !== confirmation.restaurantId
    ) {
      throw new AppError(
        ERROR_CODES.CART_CHANGED,
        "Cart has changed since preview. Please run preview_order again.",
        409,
      );
    }

    // 4. Revalidate ALL safety guardrails (open restaurant, diet, allergens, budget)
    const validation = validateCartItemsSafety({
      userDiet: user.profile.diet as DietType,
      userAllergens: user.profile.allergens,
      restaurantIsOpen: cart.restaurant.isOpen,
      restaurantName: cart.restaurant.name,
      items: cart.items.map((it) => ({
        id: it.id,
        dishId: it.dishId,
        quantity: it.quantity,
        dish: {
          ...it.dish,
          vegType: it.dish.vegType as VegType,
        },
      })),
      defaultBudgetPaise: user.profile.defaultBudgetPaise,
      activeBudgetPaise: cart.activeBudgetPaise,
      explicitMaxBudgetPaise: confirmation.effectiveBudgetPaise,
    });

    if (!validation.valid) {
      const first = validation.issues[0]!;
      throw new AppError(
        first.code as (typeof ERROR_CODES)[keyof typeof ERROR_CODES],
        first.message,
        first.code === ERROR_CODES.RESTAURANT_CLOSED ? 409 : 422,
        { issues: validation.issues },
      );
    }

    const subtotalPaise = validation.subtotalPaise;
    const deliveryFeePaise = DELIVERY_FEE_PAISE;
    const totalPaise = subtotalPaise + deliveryFeePaise;

    const currentHash = computeCartSnapshotHash({
      restaurantId: cart.restaurant.id,
      addressId: address.id,
      diet: user.profile.diet,
      allergens: user.profile.allergens,
      effectiveBudgetPaise: validation.effectiveBudgetPaise,
      totalPaise,
      items: cart.items.map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPricePaise: i.dish.pricePaise,
      })),
    });

    if (currentHash !== confirmation.cartHash || totalPaise !== confirmation.totalPaise) {
      throw new AppError(
        ERROR_CODES.CART_CHANGED,
        "Order summary or profile constraints changed since preview. Please preview again.",
        409,
      );
    }

    // 5. High-value > ₹2,000 additional confirmation check
    const threshold = env.HIGH_VALUE_THRESHOLD_PAISE || HIGH_VALUE_THRESHOLD_PAISE;
    if (
      (confirmation.requiresHighValueConfirm ||
        requiresHighValueConfirmation(totalPaise, threshold)) &&
      !input.high_value_confirmed
    ) {
      throw new AppError(
        ERROR_CODES.HIGH_VALUE_CONFIRMATION_REQUIRED,
        `Orders above ₹${threshold / 100} require explicit high-value confirmation (high_value_confirmed: true).`,
        409,
        {
          total_rupees: totalPaise / 100,
          threshold_rupees: threshold / 100,
        },
      );
    }

    // 6. Compute ETA & persistent simulator targets
    const eta = calculateOrderEta({
      restaurantLat: cart.restaurant.lat,
      restaurantLng: cart.restaurant.lng,
      userLat: address.lat,
      userLng: address.lng,
      prepMinutesList: cart.items.map((i) => i.dish.prepMinutes),
    });

    const placedAt = new Date();
    const targets = computeLifecycleTargets(placedAt, eta.prepMinutes, eta.estimatedEtaMinutes);
    const orderId = generateOrderId();

    const createdOrder = await tx.order.create({
      data: {
        id: orderId,
        userId,
        restaurantId: cart.restaurant.id,
        confirmationId: confirmation.id,
        deliveryAddressSnapshot: {
          label: address.label,
          addressLine: address.addressLine,
          city: address.city,
          lat: address.lat,
          lng: address.lng,
        },
        status: "PLACED",
        subtotalPaise,
        deliveryFeePaise,
        totalPaise,
        prepMinutes: eta.prepMinutes,
        travelMinutes: eta.travelMinutes,
        estimatedMinutes: eta.estimatedEtaMinutes,
        placedAt,
        ...targets,
      },
    });

    await tx.orderItem.createMany({
      data: cart.items.map((it) => ({
        orderId: createdOrder.id,
        dishId: it.dishId,
        dishNameSnapshot: it.dish.name,
        vegTypeSnapshot: it.dish.vegType,
        unitPricePaise: it.dish.pricePaise,
        quantity: it.quantity,
        lineTotalPaise: it.dish.pricePaise * it.quantity,
      })),
    });

    await tx.orderStatusEvent.create({
      data: {
        orderId: createdOrder.id,
        status: "PLACED",
        note: "Order placed and sent to restaurant.",
        occurredAt: placedAt,
      },
    });

    // Clear cart & bump version
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: {
        restaurantId: null,
        status: "ACTIVE",
        version: { increment: 1 },
      },
    });

    return { createdOrder, restaurantName: cart.restaurant.name, items: cart.items };
  });

  logger.info({ userId, orderId: order.createdOrder.id, event: "order_placed" });

  return {
    order_id: order.createdOrder.id,
    status: order.createdOrder.status,
    restaurant_id: order.createdOrder.restaurantId,
    restaurant_name: order.restaurantName,
    subtotal_rupees: order.createdOrder.subtotalPaise / 100,
    delivery_fee_rupees: order.createdOrder.deliveryFeePaise / 100,
    total_rupees: order.createdOrder.totalPaise / 100,
    total_paise: order.createdOrder.totalPaise,
    estimated_eta_minutes: order.createdOrder.estimatedMinutes,
    placed_at: order.createdOrder.placedAt.toISOString(),
    cancellable: true,
    items: order.items.map((it) => ({
      dish_id: it.dishId,
      name: it.dish.name,
      quantity: it.quantity,
      unit_price_rupees: it.dish.pricePaise / 100,
      line_total_rupees: (it.dish.pricePaise * it.quantity) / 100,
    })),
  };
}

export async function trackOrder(userId: string, orderId: string, now: Date = new Date()) {
  const prisma = getPrisma();
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      restaurant: { select: { id: true, name: true, city: true, cuisine: true } },
      items: true,
    },
  });

  if (!order || order.userId !== userId) {
    throw new AppError(ERROR_CODES.ORDER_NOT_FOUND, `Order '${orderId}' not found.`, 404);
  }

  const synced = await syncOrderLifecycle(prisma, order, now);
  const events = await prisma.orderStatusEvent.findMany({
    where: { orderId: synced.id },
    orderBy: { occurredAt: "asc" },
  });

  const elapsedMin = Math.floor((now.getTime() - synced.placedAt.getTime()) / 60_000);
  const remainingMinutes =
    synced.status === "DELIVERED" || synced.status === "CANCELLED"
      ? 0
      : Math.max(1, synced.estimatedMinutes - elapsedMin);

  return {
    order_id: synced.id,
    status: synced.status,
    restaurant_id: order.restaurant.id,
    restaurant_name: order.restaurant.name,
    delivery_address: synced.deliveryAddressSnapshot,
    subtotal_rupees: synced.subtotalPaise / 100,
    delivery_fee_rupees: synced.deliveryFeePaise / 100,
    total_rupees: synced.totalPaise / 100,
    total_paise: synced.totalPaise,
    estimated_eta_minutes: synced.estimatedMinutes,
    remaining_minutes: remainingMinutes,
    placed_at: synced.placedAt.toISOString(),
    cancelled_at: synced.cancelledAt?.toISOString() ?? null,
    cancel_reason: synced.cancelReason ?? null,
    cancellable: CANCELLABLE_ORDER_STATUSES.has(synced.status as OrderStatus),
    items: order.items.map((it) => ({
      dish_id: it.dishId,
      name: it.dishNameSnapshot,
      veg_type: it.vegTypeSnapshot,
      quantity: it.quantity,
      unit_price_rupees: it.unitPricePaise / 100,
      line_total_rupees: it.lineTotalPaise / 100,
    })),
    timeline: events.map((e) => ({
      status: e.status,
      note: e.note,
      occurred_at: e.occurredAt.toISOString(),
    })),
  };
}

export async function getOrderHistory(userId: string, limit = 20) {
  const prisma = getPrisma();
  const safeLimit = Math.min(Math.max(1, limit), 50);

  const orders = await prisma.order.findMany({
    where: { userId },
    include: {
      restaurant: { select: { id: true, name: true, city: true, cuisine: true } },
      items: true,
    },
    orderBy: { createdAt: "desc" },
    take: safeLimit,
  });

  const syncedOrders = await Promise.all(
    orders.map(async (o) => {
      const synced = await syncOrderLifecycle(prisma, o);
      return {
        order_id: synced.id,
        status: synced.status,
        restaurant_id: o.restaurant.id,
        restaurant_name: o.restaurant.name,
        total_rupees: synced.totalPaise / 100,
        estimated_eta_minutes: synced.estimatedMinutes,
        placed_at: synced.placedAt.toISOString(),
        cancellable: CANCELLABLE_ORDER_STATUSES.has(synced.status as OrderStatus),
        item_count: o.items.reduce((s, i) => s + i.quantity, 0),
      };
    }),
  );

  return { orders: syncedOrders };
}

export async function cancelOrder(
  userId: string,
  orderId: string,
  rawInput: unknown = {},
  now: Date = new Date(),
) {
  const input = cancelOrderSchema.parse(rawInput ?? {});
  const prisma = getPrisma();

  const existing = await prisma.order.findUnique({ where: { id: orderId } });
  if (!existing || existing.userId !== userId) {
    throw new AppError(ERROR_CODES.ORDER_NOT_FOUND, `Order '${orderId}' not found.`, 404);
  }

  // Sync simulator first so we cannot cancel an order that already moved to PREPARING+
  const synced = await syncOrderLifecycle(prisma, existing, now);

  if (!CANCELLABLE_ORDER_STATUSES.has(synced.status as OrderStatus)) {
    throw new AppError(
      ERROR_CODES.ORDER_NOT_CANCELLABLE,
      `Order '${orderId}' cannot be cancelled in status '${synced.status}'. Cancellation is allowed only during PLACED or ACCEPTED.`,
      409,
      { current_status: synced.status },
    );
  }

  const reason = input.reason || "Cancelled by user.";

  const cancelled = await prisma.$transaction(async (tx) => {
    const locked = await tx.order.findUnique({ where: { id: orderId } });
    if (!locked || !CANCELLABLE_ORDER_STATUSES.has(locked.status as OrderStatus)) {
      throw new AppError(
        ERROR_CODES.ORDER_NOT_CANCELLABLE,
        `Order '${orderId}' can no longer be cancelled.`,
        409,
      );
    }

    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        cancelReason: reason,
      },
    });

    await tx.orderStatusEvent.createMany({
      data: [
        {
          orderId,
          status: "CANCELLED",
          note: reason,
          occurredAt: now,
        },
      ],
      skipDuplicates: true,
    });

    return updated;
  });

  logger.info({ userId, orderId, event: "order_cancelled" });

  return {
    order_id: cancelled.id,
    status: cancelled.status,
    cancelled_at: cancelled.cancelledAt!.toISOString(),
    cancel_reason: cancelled.cancelReason,
  };
}
