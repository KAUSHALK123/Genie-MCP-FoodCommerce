import { describe, expect, it } from "vitest";
import {
  checkAllergenCompatibility,
  checkBudgetCompatibility,
  checkDietaryCompatibility,
  checkQuantityBounds,
  checkRestaurantAvailability,
  normalizeAllergen,
  normalizeAllergens,
  requiresHighValueConfirmation,
} from "../src/utils/guardrails.js";

describe("Deterministic guardrails", () => {
  it("normalizes whitespace, case, and allergen aliases", () => {
    expect(normalizeAllergen("  Peanuts ")).toBe("peanut");
    expect(normalizeAllergen("Tree Nuts")).toBe("tree_nut");
    expect(normalizeAllergen("Lactose")).toBe("dairy");
    expect(normalizeAllergen("Prawns")).toBe("shellfish");
    expect(normalizeAllergens(["peanuts", "PEANUT", " soya "])).toEqual(["peanut", "soy"]);
  });

  it("enforces dietary compatibility matrix", () => {
    expect(checkDietaryCompatibility("veg", "veg", false).allowed).toBe(true);
    expect(checkDietaryCompatibility("veg", "egg", false).allowed).toBe(false);
    expect(checkDietaryCompatibility("veg", "nonveg", false).allowed).toBe(false);

    expect(checkDietaryCompatibility("jain", "veg", true).allowed).toBe(true);
    expect(checkDietaryCompatibility("jain", "veg", false).allowed).toBe(false);
    expect(checkDietaryCompatibility("jain", "egg", false).allowed).toBe(false);

    expect(checkDietaryCompatibility("eggetarian", "veg", false).allowed).toBe(true);
    expect(checkDietaryCompatibility("eggetarian", "egg", false).allowed).toBe(true);
    expect(checkDietaryCompatibility("eggetarian", "nonveg", false).allowed).toBe(false);

    expect(checkDietaryCompatibility("nonveg", "nonveg", false).allowed).toBe(true);
  });

  it("blocks declared allergens including aliases and missing metadata", () => {
    const conflict = checkAllergenCompatibility(["peanuts"], ["peanut"], "Lemon Rice");
    expect(conflict.allowed).toBe(false);
    expect(conflict.code).toBe("ALLERGEN_CONFLICT");

    const missing = checkAllergenCompatibility(["peanut"], null, "Some Dish");
    expect(missing.allowed).toBe(false);
    expect(missing.code).toBe("ALLERGEN_METADATA_MISSING");

    const safe = checkAllergenCompatibility(["peanuts"], ["dairy"], "Paneer Tikka");
    expect(safe.allowed).toBe(true);
  });

  it("blocks closed restaurants and invalid quantities", () => {
    expect(checkRestaurantAvailability(false, "Spice Junction 13").allowed).toBe(false);
    expect(checkRestaurantAvailability(true, "Chaat Hub 1").allowed).toBe(true);

    expect(checkQuantityBounds(0).allowed).toBe(false);
    expect(checkQuantityBounds(-2).allowed).toBe(false);
    expect(checkQuantityBounds(51).allowed).toBe(false);
    expect(checkQuantityBounds(2).allowed).toBe(true);
  });

  it("enforces budget limits and high-value > ₹2,000 boundary", () => {
    expect(checkBudgetCompatibility(30000, 30000).allowed).toBe(true);
    expect(checkBudgetCompatibility(30100, 30000).allowed).toBe(false);

    expect(requiresHighValueConfirmation(199_900)).toBe(false); // ₹1,999
    expect(requiresHighValueConfirmation(200_000)).toBe(false); // ₹2,000
    expect(requiresHighValueConfirmation(200_100)).toBe(true); // ₹2,001
  });
});
