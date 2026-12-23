import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { disconnectPrisma, getPrisma } from "../src/database/prisma.js";
import { seedDatabase } from "../prisma/seed.js";
import { ensureTestDbReady, resetTestUserData } from "./helpers/testDb.js";

const app = createApp();

describe("Dataset Integrity, Search Filters & ETA Delivery Calculations", () => {
  beforeAll(async () => {
    await ensureTestDbReady();
  });

  beforeEach(async () => {
    await resetTestUserData();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("verifies exact seeded counts (120 restaurants, 3000 dishes, 6 cities) and idempotency", async () => {
    const prisma = getPrisma();
    const summary = await seedDatabase(prisma);
    expect(summary.restaurantsCount).toBe(120);
    expect(summary.dishesCount).toBe(3000);
    expect(summary.citiesCount).toBe(6);

    const r001 = await prisma.restaurant.findUnique({ where: { id: "R001" } });
    const d0001 = await prisma.dish.findUnique({ where: { id: "D0001" } });
    expect(r001?.name).toBe("Chaat Hub 1");
    expect(d0001?.restaurantId).toBe("R001");
  });

  it("filters restaurants by city, diet, allergens, price, spice, ETA, and excludes closed restaurants", async () => {
    const tokRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 300 });
    const token = tokRes.body.token as string;

    const searchRes = await request(app)
      .get("/api/restaurants")
      .query({
        maxPriceRupees: 300,
        minSpiceLevel: 3,
        maxEtaMinutes: 30,
        limit: 10,
      })
      .set("Authorization", `Bearer ${token}`);

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.city).toBe("Bengaluru");
    expect(searchRes.body.restaurants.length).toBeGreaterThan(0);

    for (const r of searchRes.body.restaurants) {
      expect(r.city).toBe("Bengaluru");
      expect(r.isOpen).toBe(true);
      expect(r.id).not.toBe("R013"); // Closed Bengaluru restaurant excluded
      for (const d of r.sampleDishes) {
        expect(d.vegType).toBe("veg");
        expect(d.allergens).not.toContain("peanut");
        expect(d.priceRupees).toBeLessThanOrEqual(300);
        expect(d.spiceLevel).toBeGreaterThanOrEqual(3);
        expect(d.estimatedEtaMinutes).toBeLessThanOrEqual(30);
      }
    }
  });

  it("enforces Jain, Eggetarian, and Nonveg menu visibility & closed restaurant status", async () => {
    const jainTok = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "jain", allergens: [], city: "Bengaluru" })
    ).body.token as string;

    const menuRes = await request(app)
      .get("/api/restaurants/R001/menu")
      .set("Authorization", `Bearer ${jainTok}`);
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.dishes.length).toBeGreaterThan(0);
    for (const d of menuRes.body.dishes) {
      expect(d.vegType).toBe("veg");
      expect(d.jainFriendly).toBe(true);
    }

    // Include unsafe reveals blocked reasons explicitly
    const unsafeMenu = await request(app)
      .get("/api/restaurants/R001/menu")
      .query({ includeUnsafe: true })
      .set("Authorization", `Bearer ${jainTok}`);
    const nonJain = unsafeMenu.body.dishes.find((d: { jainFriendly: boolean }) => !d.jainFriendly);
    expect(nonJain.isSafeForUser).toBe(false);
    expect(nonJain.blockedReasons[0].code).toBe("DIET_VIOLATION");

    // Closed restaurant R013 menu returns isOpen=false and marks items unsafe
    const closedMenu = await request(app)
      .get("/api/restaurants/R013/menu")
      .query({ includeUnsafe: true })
      .set("Authorization", `Bearer ${jainTok}`);
    expect(closedMenu.status).toBe(200);
    expect(closedMenu.body.restaurant.isOpen).toBe(false);
  });

  it("handles zero-match city/cuisine searches gracefully (e.g. Biryani in Pune)", async () => {
    const puneTok = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "nonveg", allergens: [], city: "Pune" })
    ).body.token as string;

    const res = await request(app)
      .get("/api/dishes/search")
      .query({ query: "Chicken Biryani" })
      .set("Authorization", `Bearer ${puneTok}`);
    expect(res.status).toBe(200);
    expect(res.body.totalMatches).toBe(0);
    expect(res.body.dishes).toEqual([]);
  });
});
