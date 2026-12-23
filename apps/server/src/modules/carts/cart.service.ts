import {
  addToCartSchema,
  AppError,
  calculateOrderEta,
  checkAllergenCompatibility,
  checkBudgetCompatibility,
  checkDietaryCompatibility,
  checkQuantityBounds,
  checkRestaurantAvailability,
  DELIVERY_FEE_PAISE,
  type DietType,
  ERROR_CODES,
  resolveEffectiveBudgetPaise,
  updateCartItemSchema,
  type VegType,
} from "@twiggy/shared";
import { getPrisma } from "../../database/prisma.js";
import {
  invalidateActiveConfirmations,
  validateCartItemsSafety,
} from "../guardrails/guardrail.service.js";
import { logger } from "../../utils/logger.js";

async function loadUserCartWithDetails(userId: string) {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: true,
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
      cart: {
        include: {
          restaurant: true,
          items: {
            include: { dish: true },
            orderBy: { createdAt: "asc" },
          },
        },
      },
    },
  });

  if (!user || !user.profile) {
    throw new AppError(ERROR_CODES.USER_NOT_FOUND, "User profile not found.", 404);
  }
  return user;
}

export function formatCartResponse(user: Awaited<ReturnType<typeof loadUserCartWithDetails>>) {
  const cart = user.cart;
  const profile = user.profile!;
  const defaultAddress = user.addresses[0] ?? null;

  if (!cart || cart.items.length === 0 || !cart.restaurant) {
    const effBudget = resolveEffectiveBudgetPaise(
      profile.defaultBudgetPaise,
      cart?.activeBudgetPaise ?? null,
    );
    return {
      id: cart?.id ?? null,
      version: cart?.version ?? 1,
      restaurant: null,
      items: [],
      itemCount: 0,
      subtotalPaise: 0,
      subtotalRupees: 0,
      deliveryFeePaise: 0,
      deliveryFeeRupees: 0,
      totalPaise: 0,
      totalRupees: 0,
      estimatedEtaMinutes: null,
      effectiveBudgetPaise: effBudget,
      effectiveBudgetRupees: effBudget != null ? effBudget / 100 : null,
      withinBudget: true,
      validation: { valid: true, issues: [] },
    };
  }

  const validation = validateCartItemsSafety({
    userDiet: profile.diet as DietType,
    userAllergens: profile.allergens,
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
    defaultBudgetPaise: profile.defaultBudgetPaise,
    activeBudgetPaise: cart.activeBudgetPaise,
  });

  const eta = defaultAddress
    ? calculateOrderEta({
        restaurantLat: cart.restaurant.lat,
        restaurantLng: cart.restaurant.lng,
        userLat: defaultAddress.lat,
        userLng: defaultAddress.lng,
        prepMinutesList: cart.items.map((i) => i.dish.prepMinutes),
      })
    : null;

  const subtotalPaise = validation.subtotalPaise;
  const deliveryFeePaise = DELIVERY_FEE_PAISE;
  const totalPaise = subtotalPaise + deliveryFeePaise;

  return {
    id: cart.id,
    version: cart.version,
    restaurant: {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
      cuisine: cart.restaurant.cuisine,
      isOpen: cart.restaurant.isOpen,
      rating: cart.restaurant.rating,
    },
    items: cart.items.map((it) => ({
      cartItemId: it.id,
      dishId: it.dishId,
      name: it.dish.name,
      vegType: it.dish.vegType,
      jainFriendly: it.dish.jainFriendly,
      spiceLevel: it.dish.spiceLevel,
      allergens: it.dish.allergens,
      quantity: it.quantity,
      unitPricePaise: it.dish.pricePaise,
      unitPriceRupees: it.dish.pricePaise / 100,
      lineTotalPaise: it.dish.pricePaise * it.quantity,
      lineTotalRupees: (it.dish.pricePaise * it.quantity) / 100,
      prepMinutes: it.dish.prepMinutes,
    })),
    itemCount: cart.items.reduce((sum, i) => sum + i.quantity, 0),
    subtotalPaise,
    subtotalRupees: subtotalPaise / 100,
    deliveryFeePaise,
    deliveryFeeRupees: deliveryFeePaise / 100,
    totalPaise,
    totalRupees: totalPaise / 100,
    estimatedEtaMinutes: eta?.estimatedEtaMinutes ?? null,
    distanceKm: eta?.distanceKm ?? null,
    effectiveBudgetPaise: validation.effectiveBudgetPaise,
    effectiveBudgetRupees:
      validation.effectiveBudgetPaise != null ? validation.effectiveBudgetPaise / 100 : null,
    withinBudget: validation.withinBudget,
    validation: {
      valid: validation.valid,
      issues: validation.issues,
    },
  };
}

export async function viewCart(userId: string) {
  const user = await loadUserCartWithDetails(userId);
  return formatCartResponse(user);
}

export async function addToCart(userId: string, rawInput: unknown) {
  const input = addToCartSchema.parse(rawInput);
  const prisma = getPrisma();

  await prisma.$transaction(async (tx) => {
    const qtyCheck = checkQuantityBounds(input.quantity);
    if (!qtyCheck.allowed) {
      throw new AppError(qtyCheck.code!, qtyCheck.message!, 400, qtyCheck.details);
    }

    const user = await tx.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user || !user.profile) {
      throw new AppError(ERROR_CODES.USER_NOT_FOUND, "User profile not found.", 404);
    }

    const dish = await tx.dish.findUnique({
      where: { id: input.dish_id },
      include: { restaurant: true },
    });
    if (!dish) {
      throw new AppError(ERROR_CODES.DISH_NOT_FOUND, `Dish '${input.dish_id}' not found.`, 404);
    }

    // Deterministic guardrails BEFORE modifying cart
    const openCheck = checkRestaurantAvailability(dish.restaurant.isOpen, dish.restaurant.name);
    if (!openCheck.allowed) {
      logger.warn({ userId, dishId: dish.id, code: openCheck.code });
      throw new AppError(openCheck.code!, openCheck.message!, 409);
    }

    const dietCheck = checkDietaryCompatibility(
      user.profile.diet as DietType,
      dish.vegType as VegType,
      dish.jainFriendly,
    );
    if (!dietCheck.allowed) {
      logger.warn({ userId, dishId: dish.id, code: dietCheck.code });
      throw new AppError(dietCheck.code!, dietCheck.message!, 422, dietCheck.details);
    }

    const allergenCheck = checkAllergenCompatibility(
      user.profile.allergens,
      dish.allergens,
      dish.name,
    );
    if (!allergenCheck.allowed) {
      logger.warn({ userId, dishId: dish.id, code: allergenCheck.code });
      throw new AppError(allergenCheck.code!, allergenCheck.message!, 422, allergenCheck.details);
    }

    let cart = await tx.cart.findUnique({
      where: { userId },
      include: { items: { include: { dish: true } } },
    });

    if (!cart) {
      cart = await tx.cart.create({
        data: { userId, activeBudgetPaise: user.profile.defaultBudgetPaise },
        include: { items: { include: { dish: true } } },
      });
    }

    // Enforce single-restaurant cart without silent deletion
    let currentItems = cart.items;
    if (cart.restaurantId && cart.restaurantId !== dish.restaurantId && currentItems.length > 0) {
      if (!input.replace_cart_if_different_restaurant) {
        throw new AppError(
          ERROR_CODES.DIFFERENT_RESTAURANT_IN_CART,
          `Your cart already has items from restaurant '${cart.restaurantId}'. Clear your cart or confirm replacement before adding from '${dish.restaurant.name}'.`,
          409,
          {
            current_restaurant_id: cart.restaurantId,
            requested_restaurant_id: dish.restaurantId,
          },
        );
      }
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      currentItems = [];
    }

    const existingItem = currentItems.find((i) => i.dishId === dish.id);
    const nextQty = (existingItem?.quantity ?? 0) + input.quantity;
    const nextQtyCheck = checkQuantityBounds(nextQty);
    if (!nextQtyCheck.allowed) {
      throw new AppError(nextQtyCheck.code!, nextQtyCheck.message!, 400, nextQtyCheck.details);
    }

    const projectedSubtotalPaise =
      currentItems
        .filter((i) => i.dishId !== dish.id)
        .reduce((sum, i) => sum + i.dish.pricePaise * i.quantity, 0) +
      dish.pricePaise * nextQty;

    const explicitBudgetPaise =
      input.max_budget_rupees !== undefined ? Math.round(input.max_budget_rupees * 100) : null;
    const effectiveBudgetPaise = resolveEffectiveBudgetPaise(
      user.profile.defaultBudgetPaise,
      cart.activeBudgetPaise,
      explicitBudgetPaise,
    );
    const budgetCheck = checkBudgetCompatibility(projectedSubtotalPaise, effectiveBudgetPaise);
    if (!budgetCheck.allowed) {
      logger.warn({ userId, dishId: dish.id, code: budgetCheck.code });
      throw new AppError(budgetCheck.code!, budgetCheck.message!, 422, budgetCheck.details);
    }

    if (existingItem) {
      await tx.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: nextQty },
      });
    } else {
      await tx.cartItem.create({
        data: {
          cartId: cart.id,
          dishId: dish.id,
          quantity: input.quantity,
        },
      });
    }

    const nextActiveBudgetPaise =
      explicitBudgetPaise !== null &&
      (cart.activeBudgetPaise === null || explicitBudgetPaise < cart.activeBudgetPaise)
        ? explicitBudgetPaise
        : cart.activeBudgetPaise;

    await tx.cart.update({
      where: { id: cart.id },
      data: {
        restaurantId: dish.restaurantId,
        status: "ACTIVE",
        activeBudgetPaise: nextActiveBudgetPaise,
        version: { increment: 1 },
      },
    });

    await invalidateActiveConfirmations(tx, userId);
  });

  return viewCart(userId);
}

export async function updateCartItem(userId: string, itemOrDishId: string, rawInput: unknown) {
  const input = updateCartItemSchema.parse(rawInput);
  const prisma = getPrisma();

  await prisma.$transaction(async (tx) => {
    const qtyCheck = checkQuantityBounds(input.quantity);
    if (!qtyCheck.allowed) {
      throw new AppError(qtyCheck.code!, qtyCheck.message!, 400, qtyCheck.details);
    }

    const user = await tx.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user || !user.profile) {
      throw new AppError(ERROR_CODES.USER_NOT_FOUND, "User profile not found.", 404);
    }

    const cart = await tx.cart.findUnique({
      where: { userId },
      include: {
        restaurant: true,
        items: { include: { dish: true } },
      },
    });
    if (!cart || cart.items.length === 0) {
      throw new AppError(ERROR_CODES.CART_ITEM_NOT_FOUND, "Cart item not found.", 404);
    }

    const targetItem = cart.items.find((i) => i.id === itemOrDishId || i.dishId === itemOrDishId);
    if (!targetItem) {
      throw new AppError(ERROR_CODES.CART_ITEM_NOT_FOUND, "Cart item not found.", 404);
    }

    const openCheck = checkRestaurantAvailability(
      cart.restaurant?.isOpen ?? false,
      cart.restaurant?.name,
    );
    if (!openCheck.allowed) {
      throw new AppError(openCheck.code!, openCheck.message!, 409);
    }

    const dietCheck = checkDietaryCompatibility(
      user.profile.diet as DietType,
      targetItem.dish.vegType as VegType,
      targetItem.dish.jainFriendly,
    );
    if (!dietCheck.allowed) {
      throw new AppError(dietCheck.code!, dietCheck.message!, 422, dietCheck.details);
    }

    const allergenCheck = checkAllergenCompatibility(
      user.profile.allergens,
      targetItem.dish.allergens,
      targetItem.dish.name,
    );
    if (!allergenCheck.allowed) {
      throw new AppError(allergenCheck.code!, allergenCheck.message!, 422, allergenCheck.details);
    }

    const projectedSubtotalPaise =
      cart.items
        .filter((i) => i.id !== targetItem.id)
        .reduce((sum, i) => sum + i.dish.pricePaise * i.quantity, 0) +
      targetItem.dish.pricePaise * input.quantity;

    const explicitBudgetPaise =
      input.max_budget_rupees !== undefined ? Math.round(input.max_budget_rupees * 100) : null;
    const effectiveBudgetPaise = resolveEffectiveBudgetPaise(
      user.profile.defaultBudgetPaise,
      cart.activeBudgetPaise,
      explicitBudgetPaise,
    );
    const budgetCheck = checkBudgetCompatibility(projectedSubtotalPaise, effectiveBudgetPaise);
    if (!budgetCheck.allowed) {
      throw new AppError(budgetCheck.code!, budgetCheck.message!, 422, budgetCheck.details);
    }

    await tx.cartItem.update({
      where: { id: targetItem.id },
      data: { quantity: input.quantity },
    });

    const nextActiveBudgetPaise =
      explicitBudgetPaise !== null &&
      (cart.activeBudgetPaise === null || explicitBudgetPaise < cart.activeBudgetPaise)
        ? explicitBudgetPaise
        : cart.activeBudgetPaise;

    await tx.cart.update({
      where: { id: cart.id },
      data: {
        activeBudgetPaise: nextActiveBudgetPaise,
        version: { increment: 1 },
      },
    });

    await invalidateActiveConfirmations(tx, userId);
  });

  return viewCart(userId);
}

export async function removeFromCart(userId: string, itemOrDishId: string) {
  const prisma = getPrisma();

  await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.findUnique({
      where: { userId },
      include: { items: true },
    });
    if (!cart) {
      throw new AppError(ERROR_CODES.CART_ITEM_NOT_FOUND, "Cart item not found.", 404);
    }

    const target = cart.items.find((i) => i.id === itemOrDishId || i.dishId === itemOrDishId);
    if (!target) {
      throw new AppError(ERROR_CODES.CART_ITEM_NOT_FOUND, "Cart item not found.", 404);
    }

    await tx.cartItem.delete({ where: { id: target.id } });
    const remaining = cart.items.length - 1;

    await tx.cart.update({
      where: { id: cart.id },
      data: {
        restaurantId: remaining === 0 ? null : cart.restaurantId,
        version: { increment: 1 },
      },
    });

    await invalidateActiveConfirmations(tx, userId);
  });

  return viewCart(userId);
}

export async function clearCart(userId: string) {
  const prisma = getPrisma();

  await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.findUnique({ where: { userId } });
    const profile = await tx.userProfile.findUnique({ where: { userId } });
    if (cart) {
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: {
          restaurantId: null,
          activeBudgetPaise: profile?.defaultBudgetPaise ?? null,
          version: { increment: 1 },
        },
      });
    }
    await invalidateActiveConfirmations(tx, userId);
  });

  return viewCart(userId);
}
