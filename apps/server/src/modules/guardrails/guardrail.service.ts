import crypto from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  checkBudgetCompatibility,
  checkDietaryCompatibility,
  checkAllergenCompatibility,
  checkRestaurantAvailability,
  type DietType,
  resolveEffectiveBudgetPaise,
  type VegType,
} from "@twiggy/shared";

type DbClient = PrismaClient | Prisma.TransactionClient;

export async function invalidateActiveConfirmations(db: DbClient, userId: string): Promise<void> {
  await db.orderConfirmation.updateMany({
    where: {
      userId,
      status: "ACTIVE",
      usedAt: null,
    },
    data: { status: "INVALIDATED" },
  });
}

export interface CanonicalCartHashInput {
  restaurantId: string;
  addressId: string;
  diet: string;
  allergens: string[];
  effectiveBudgetPaise: number | null;
  totalPaise: number;
  items: Array<{ dishId: string; quantity: number; unitPricePaise: number }>;
}

export function computeCartSnapshotHash(input: CanonicalCartHashInput): string {
  const sortedItems = [...input.items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((i) => `${i.dishId}:${i.quantity}:${i.unitPricePaise}`);
  const payload = JSON.stringify({
    restaurantId: input.restaurantId,
    addressId: input.addressId,
    diet: input.diet,
    allergens: [...input.allergens].sort(),
    effectiveBudgetPaise: input.effectiveBudgetPaise,
    totalPaise: input.totalPaise,
    items: sortedItems,
  });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

export interface CartItemWithDishAndRestaurant {
  id: string;
  dishId: string;
  quantity: number;
  dish: {
    id: string;
    name: string;
    vegType: VegType;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    pricePaise: number;
    prepMinutes: number;
    restaurantId: string;
  };
}

export interface CartValidationSummary {
  valid: boolean;
  issues: Array<{
    dishId: string;
    dishName: string;
    code: string;
    message: string;
  }>;
  subtotalPaise: number;
  effectiveBudgetPaise: number | null;
  withinBudget: boolean;
}

export function validateCartItemsSafety(params: {
  userDiet: DietType;
  userAllergens: string[];
  restaurantIsOpen: boolean;
  restaurantName: string;
  items: CartItemWithDishAndRestaurant[];
  defaultBudgetPaise: number | null;
  activeBudgetPaise: number | null;
  explicitMaxBudgetPaise?: number | null;
}): CartValidationSummary {
  const issues: CartValidationSummary["issues"] = [];
  let subtotalPaise = 0;

  const restCheck = checkRestaurantAvailability(params.restaurantIsOpen, params.restaurantName);
  if (!restCheck.allowed && params.items.length > 0) {
    issues.push({
      dishId: params.items[0]!.dishId,
      dishName: params.items[0]!.dish.name,
      code: restCheck.code!,
      message: restCheck.message!,
    });
  }

  for (const item of params.items) {
    subtotalPaise += item.dish.pricePaise * item.quantity;

    const dietCheck = checkDietaryCompatibility(
      params.userDiet,
      item.dish.vegType,
      item.dish.jainFriendly,
    );
    if (!dietCheck.allowed) {
      issues.push({
        dishId: item.dishId,
        dishName: item.dish.name,
        code: dietCheck.code!,
        message: dietCheck.message!,
      });
    }

    const allergenCheck = checkAllergenCompatibility(
      params.userAllergens,
      item.dish.allergens,
      item.dish.name,
    );
    if (!allergenCheck.allowed) {
      issues.push({
        dishId: item.dishId,
        dishName: item.dish.name,
        code: allergenCheck.code!,
        message: allergenCheck.message!,
      });
    }
  }

  const effectiveBudgetPaise = resolveEffectiveBudgetPaise(
    params.defaultBudgetPaise,
    params.activeBudgetPaise,
    params.explicitMaxBudgetPaise,
  );
  const budgetCheck = checkBudgetCompatibility(subtotalPaise, effectiveBudgetPaise);
  if (!budgetCheck.allowed) {
    issues.push({
      dishId: "CART_TOTAL",
      dishName: "Cart Total",
      code: budgetCheck.code!,
      message: budgetCheck.message!,
    });
  }

  return {
    valid: issues.length === 0,
    issues,
    subtotalPaise,
    effectiveBudgetPaise,
    withinBudget: budgetCheck.allowed,
  };
}
