import {
  ALLERGEN_ALIASES,
  type DietType,
  HIGH_VALUE_THRESHOLD_PAISE,
  MAX_CART_ITEM_QUANTITY,
  type VegType,
} from "../constants/domain.js";
import { ERROR_CODES, type ErrorCode } from "../errors/codes.js";

export interface GuardrailDecision {
  allowed: boolean;
  code?: ErrorCode;
  message?: string;
  details?: Record<string, unknown>;
}

const OK: GuardrailDecision = { allowed: true };

/**
 * Normalizes any raw allergen token into its canonical lowercase singular key when known,
 * or normalized snake_case for custom declared allergens.
 */
export function normalizeAllergen(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!cleaned) {
    return "";
  }
  return ALLERGEN_ALIASES[cleaned] ?? cleaned;
}

export function normalizeAllergens(list: readonly string[]): string[] {
  const set = new Set<string>();
  for (const item of list) {
    const normalized = normalizeAllergen(item);
    if (normalized) {
      set.add(normalized);
    }
  }
  return Array.from(set);
}

/**
 * Validates dietary compatibility against verified dataset semantics:
 * - veg -> veg only
 * - jain -> veg AND jainFriendly === true
 * - eggetarian -> veg OR egg
 * - nonveg -> veg, egg, or nonveg
 */
export function checkDietaryCompatibility(
  userDiet: DietType,
  dishVegType: VegType,
  dishJainFriendly: boolean,
): GuardrailDecision {
  if (userDiet === "veg" && dishVegType !== "veg") {
    return {
      allowed: false,
      code: ERROR_CODES.DIET_VIOLATION,
      message: `Dish veg_type '${dishVegType}' is incompatible with vegetarian ('veg') diet.`,
      details: { user_diet: userDiet, dish_veg_type: dishVegType },
    };
  }
  if (userDiet === "jain" && (dishVegType !== "veg" || !dishJainFriendly)) {
    return {
      allowed: false,
      code: ERROR_CODES.DIET_VIOLATION,
      message: "Dish is not Jain-friendly.",
      details: {
        user_diet: userDiet,
        dish_veg_type: dishVegType,
        jain_friendly: dishJainFriendly,
      },
    };
  }
  if (userDiet === "eggetarian" && dishVegType === "nonveg") {
    return {
      allowed: false,
      code: ERROR_CODES.DIET_VIOLATION,
      message: "Non-vegetarian dish is incompatible with eggetarian diet.",
      details: { user_diet: userDiet, dish_veg_type: dishVegType },
    };
  }
  return OK;
}

/**
 * Checks whether a dish conflicts with any declared user allergen.
 * Missing/non-array allergen metadata is treated conservatively as unsafe.
 */
export function checkAllergenCompatibility(
  userAllergensRaw: readonly string[],
  dishAllergensRaw: readonly string[] | null | undefined,
  dishName = "",
): GuardrailDecision {
  const userAllergens = normalizeAllergens(userAllergensRaw);
  if (userAllergens.length === 0) {
    return OK;
  }

  if (!Array.isArray(dishAllergensRaw)) {
    return {
      allowed: false,
      code: ERROR_CODES.ALLERGEN_METADATA_MISSING,
      message:
        "Allergen metadata for this dish is missing or unreadable; blocked conservatively for safety.",
      details: { user_allergens: userAllergens },
    };
  }

  const dishAllergens = normalizeAllergens(dishAllergensRaw);
  const dishAllergenSet = new Set(dishAllergens);
  const conflicts = userAllergens.filter((a) => dishAllergenSet.has(a));

  // Conservative fallback for custom/unmapped allergens mentioned explicitly in dish name
  const lowerName = dishName.toLowerCase();
  for (const ua of userAllergens) {
    if (!conflicts.includes(ua)) {
      const tokenForMatch = ua.replace(/_/g, " ");
      if (tokenForMatch.length >= 3 && lowerName.includes(tokenForMatch)) {
        conflicts.push(ua);
      }
    }
  }

  if (conflicts.length > 0) {
    return {
      allowed: false,
      code: ERROR_CODES.ALLERGEN_CONFLICT,
      message: `Dish contains declared user allergen(s): ${conflicts.join(", ")}.`,
      details: { conflicting_allergens: conflicts, dish_allergens: dishAllergens },
    };
  }

  return OK;
}

export function checkRestaurantAvailability(
  isOpen: boolean,
  restaurantName?: string,
): GuardrailDecision {
  if (!isOpen) {
    return {
      allowed: false,
      code: ERROR_CODES.RESTAURANT_CLOSED,
      message: restaurantName
        ? `Restaurant '${restaurantName}' is currently closed and cannot accept orders.`
        : "Restaurant is currently closed and cannot accept orders.",
    };
  }
  return OK;
}

export function checkQuantityBounds(quantity: number): GuardrailDecision {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CART_ITEM_QUANTITY) {
    return {
      allowed: false,
      code: ERROR_CODES.INVALID_QUANTITY,
      message: `Quantity must be an integer between 1 and ${MAX_CART_ITEM_QUANTITY}.`,
      details: { quantity },
    };
  }
  return OK;
}

export function resolveEffectiveBudgetPaise(
  defaultBudgetPaise: number | null | undefined,
  activeBudgetPaise: number | null | undefined,
  explicitMaxBudgetPaise?: number | null,
): number | null {
  const candidates = [defaultBudgetPaise, activeBudgetPaise, explicitMaxBudgetPaise].filter(
    (v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0,
  );
  if (candidates.length === 0) {
    return null;
  }
  return Math.min(...candidates);
}

export function checkBudgetCompatibility(
  projectedTotalPaise: number,
  effectiveBudgetPaise: number | null | undefined,
): GuardrailDecision {
  if (effectiveBudgetPaise == null) {
    return OK;
  }
  if (projectedTotalPaise > effectiveBudgetPaise) {
    return {
      allowed: false,
      code: ERROR_CODES.BUDGET_EXCEEDED,
      message: `Projected total ₹${(projectedTotalPaise / 100).toFixed(2)} exceeds active budget limit ₹${(effectiveBudgetPaise / 100).toFixed(2)}.`,
      details: {
        projected_total_paise: projectedTotalPaise,
        budget_paise: effectiveBudgetPaise,
        projected_total_rupees: Number((projectedTotalPaise / 100).toFixed(2)),
        budget_rupees: Number((effectiveBudgetPaise / 100).toFixed(2)),
      },
    };
  }
  return OK;
}

export function requiresHighValueConfirmation(
  totalPaise: number,
  thresholdPaise = HIGH_VALUE_THRESHOLD_PAISE,
): boolean {
  return totalPaise > thresholdPaise;
}

export interface DishSafetyEvaluationInput {
  userDiet: DietType;
  userAllergens: readonly string[];
  restaurantIsOpen: boolean;
  restaurantName?: string;
  dishVegType: VegType;
  dishJainFriendly: boolean;
  dishAllergens: readonly string[] | null | undefined;
  dishName?: string;
}

export function evaluateDishSafety(input: DishSafetyEvaluationInput): {
  isSafe: boolean;
  reasons: GuardrailDecision[];
} {
  const checks: GuardrailDecision[] = [
    checkRestaurantAvailability(input.restaurantIsOpen, input.restaurantName),
    checkDietaryCompatibility(input.userDiet, input.dishVegType, input.dishJainFriendly),
    checkAllergenCompatibility(input.userAllergens, input.dishAllergens, input.dishName),
  ];

  const failures = checks.filter((c) => !c.allowed);
  return {
    isSafe: failures.length === 0,
    reasons: failures,
  };
}
