import crypto from "node:crypto";
import {
  AppError,
  calculateOrderEta,
  DELIVERY_FEE_PAISE,
  type DietType,
  ERROR_CODES,
  HIGH_VALUE_THRESHOLD_PAISE,
  previewOrderSchema,
  requiresHighValueConfirmation,
  type VegType,
} from "@twiggy/shared";
import { getEnv } from "../../config/env.js";
import { getPrisma } from "../../database/prisma.js";
import {
  computeCartSnapshotHash,
  invalidateActiveConfirmations,
  validateCartItemsSafety,
} from "../guardrails/guardrail.service.js";
import { logger } from "../../utils/logger.js";

export async function previewOrder(userId: string, rawInput: unknown = {}) {
  const input = previewOrderSchema.parse(rawInput ?? {});
  const prisma = getPrisma();
  const env = getEnv();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: true,
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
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
    throw new AppError(ERROR_CODES.EMPTY_CART, "Cannot preview an empty cart.", 400);
  }

  const address = input.address_id
    ? user.addresses.find((a) => a.id === input.address_id)
    : user.addresses[0];
  if (!address) {
    throw new AppError(
      ERROR_CODES.ADDRESS_NOT_FOUND,
      "A valid delivery address belonging to your account is required.",
      400,
    );
  }

  const explicitMaxBudgetPaise =
    input.max_budget_rupees !== undefined ? Math.round(input.max_budget_rupees * 100) : null;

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
    explicitMaxBudgetPaise,
  });

  if (!validation.valid) {
    const firstIssue = validation.issues[0]!;
    logger.warn({ userId, code: firstIssue.code, event: "preview_rejected" });
    throw new AppError(
      firstIssue.code as (typeof ERROR_CODES)[keyof typeof ERROR_CODES],
      firstIssue.message,
      firstIssue.code === ERROR_CODES.RESTAURANT_CLOSED ? 409 : 422,
      { issues: validation.issues },
    );
  }

  const eta = calculateOrderEta({
    restaurantLat: cart.restaurant.lat,
    restaurantLng: cart.restaurant.lng,
    userLat: address.lat,
    userLng: address.lng,
    prepMinutesList: cart.items.map((i) => i.dish.prepMinutes),
  });

  const subtotalPaise = validation.subtotalPaise;
  const deliveryFeePaise = DELIVERY_FEE_PAISE;
  const totalPaise = subtotalPaise + deliveryFeePaise;
  const highValueThreshold = env.HIGH_VALUE_THRESHOLD_PAISE || HIGH_VALUE_THRESHOLD_PAISE;
  const requiresHighValueConfirm = requiresHighValueConfirmation(totalPaise, highValueThreshold);

  const cartHash = computeCartSnapshotHash({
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

  const confirmationToken = `conf_${crypto.randomBytes(24).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + env.CONFIRMATION_TTL_SECONDS * 1000);

  await prisma.$transaction(async (tx) => {
    await invalidateActiveConfirmations(tx, userId);

    // Persist stricter explicit budget onto cart if provided for this ordering session
    if (
      explicitMaxBudgetPaise !== null &&
      (cart.activeBudgetPaise === null || explicitMaxBudgetPaise < cart.activeBudgetPaise)
    ) {
      await tx.cart.update({
        where: { id: cart.id },
        data: { activeBudgetPaise: explicitMaxBudgetPaise },
      });
    }

    await tx.orderConfirmation.create({
      data: {
        confirmationToken,
        userId,
        cartId: cart.id,
        restaurantId: cart.restaurant!.id,
        addressId: address.id,
        status: "ACTIVE",
        cartVersion: cart.version,
        cartHash,
        effectiveBudgetPaise: validation.effectiveBudgetPaise,
        subtotalPaise,
        deliveryFeePaise,
        totalPaise,
        estimatedMinutes: eta.estimatedEtaMinutes,
        requiresHighValueConfirm,
        expiresAt,
      },
    });
  });

  return {
    confirmation_id: confirmationToken,
    expires_at: expiresAt.toISOString(),
    cart_version: cart.version,
    requires_high_value_confirmation: requiresHighValueConfirm,
    high_value_threshold_rupees: highValueThreshold / 100,
    summary: {
      restaurant_id: cart.restaurant.id,
      restaurant_name: cart.restaurant.name,
      delivery_address: {
        id: address.id,
        label: address.label,
        address_line: address.addressLine,
        city: address.city,
      },
      items: cart.items.map((i) => ({
        dish_id: i.dishId,
        name: i.dish.name,
        quantity: i.quantity,
        unit_price_rupees: i.dish.pricePaise / 100,
        line_total_rupees: (i.dish.pricePaise * i.quantity) / 100,
      })),
      subtotal_rupees: subtotalPaise / 100,
      delivery_fee_rupees: deliveryFeePaise / 100,
      total_rupees: totalPaise / 100,
      subtotal_paise: subtotalPaise,
      delivery_fee_paise: deliveryFeePaise,
      total_paise: totalPaise,
      estimated_eta_minutes: eta.estimatedEtaMinutes,
      prep_minutes: eta.prepMinutes,
      travel_minutes: eta.travelMinutes,
    },
    safety_checks_passed: {
      restaurant_open: true,
      diet_ok: true,
      allergens_ok: true,
      budget_ok: true,
    },
  };
}

/**
 * Records explicit human consent from UI/chat turn (used by Genie in Phase 3+).
 */
export async function recordExplicitHumanApproval(
  userId: string,
  confirmationToken: string,
  highValueConfirmed = false,
) {
  const prisma = getPrisma();
  const existing = await prisma.orderConfirmation.findUnique({
    where: { confirmationToken },
  });
  if (!existing || existing.userId !== userId) {
    throw new AppError(ERROR_CODES.CONFIRMATION_INVALID, "Invalid confirmation ID.", 400);
  }
  if (existing.usedAt || existing.status === "CONSUMED") {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_ALREADY_USED,
      "Confirmation ID has already been used.",
      409,
    );
  }
  if (existing.status !== "ACTIVE") {
    throw new AppError(ERROR_CODES.CART_CHANGED, "Confirmation is no longer active.", 409);
  }
  if (existing.expiresAt.getTime() <= Date.now()) {
    throw new AppError(ERROR_CODES.CONFIRMATION_EXPIRED, "Confirmation ID has expired.", 409);
  }

  return prisma.orderConfirmation.update({
    where: { id: existing.id },
    data: {
      humanApprovedAt: existing.humanApprovedAt ?? new Date(),
      ...(highValueConfirmed ? { highValueApprovedAt: new Date() } : {}),
    },
  });
}
