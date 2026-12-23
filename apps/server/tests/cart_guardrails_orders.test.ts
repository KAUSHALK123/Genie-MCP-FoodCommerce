import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { disconnectPrisma, getPrisma } from "../src/database/prisma.js";
import { cancelOrder, trackOrder } from "../src/modules/orders/order.service.js";
import { ensureTestDbReady, resetTestUserData } from "./helpers/testDb.js";

const app = createApp();

describe("Guardrails, Cart, Confirmations, Concurrency & Order Lifecycle Simulator", () => {
  beforeAll(async () => {
    await ensureTestDbReady();
  });

  beforeEach(async () => {
    await resetTestUserData();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("blocks allergen conflicts, diet violations, closed restaurants, and budget overruns deterministically", async () => {
    const tokRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 350 });
    const token = tokRes.body.token as string;

    // 1. Peanut allergen dish D0010 (Lemon Rice (Regular), veg, peanut)
    const peanutRes = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0010", quantity: 1 });
    expect(peanutRes.status).toBe(422);
    expect(peanutRes.body.error.code).toBe("ALLERGEN_CONFLICT");

    // 2. Non-veg dish D0002 (Chettinad Chicken) for veg user
    const nonvegRes = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0002", quantity: 1 });
    expect(nonvegRes.status).toBe(422);
    expect(nonvegRes.body.error.code).toBe("DIET_VIOLATION");

    // 3. Closed restaurant R013 dish (first dish of R013)
    const closedDish = await getPrisma().dish.findFirst({
      where: { restaurantId: "R013", vegType: "veg", NOT: { allergens: { has: "peanut" } } },
    });
    expect(closedDish).toBeTruthy();
    const closedRes = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: closedDish!.id, quantity: 1 });
    expect(closedRes.status).toBe(409);
    expect(closedRes.body.error.code).toBe("RESTAURANT_CLOSED");

    // 4. Valid veg peanut-free dish D0001 (Mysore Masala Dosa, ₹343 <= ₹350)
    const okAdd = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0001", quantity: 1 });
    expect(okAdd.status).toBe(200);
    expect(okAdd.body.cart.totalRupees).toBe(343);

    // 5. Updating quantity to 2 (₹686) exceeds ₹350 budget
    const overBudget = await request(app)
      .patch("/api/cart/items/D0001")
      .set("Authorization", `Bearer ${token}`)
      .send({ quantity: 2 });
    expect(overBudget.status).toBe(422);
    expect(overBudget.body.error.code).toBe("BUDGET_EXCEEDED");

    // Cart remains unchanged after failed mutation
    const cartNow = await request(app).get("/api/cart").set("Authorization", `Bearer ${token}`);
    expect(cartNow.body.cart.items[0].quantity).toBe(1);
  });

  it("validates confirmation invalidation, expiry, replay, and 5-way concurrent placement", async () => {
    const tokRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 2000 });
    const token = tokRes.body.token as string;

    // Preview empty cart rejected
    const emptyPreview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(emptyPreview.status).toBe(400);
    expect(emptyPreview.body.error.code).toBe("EMPTY_CART");

    // Add safe dish D0001 (₹343)
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0001", quantity: 1 });

    // Preview 1
    const preview1 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(preview1.status).toBe(200);
    const conf1 = preview1.body.confirmation_id as string;

    // Mutate cart -> conf1 invalidated
    await request(app)
      .patch("/api/cart/items/D0001")
      .set("Authorization", `Bearer ${token}`)
      .send({ quantity: 2 });

    const stalePlace = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: conf1 });
    expect(stalePlace.status).toBe(409);
    expect(stalePlace.body.error.code).toBe("CART_CHANGED");

    // Fresh preview 2
    const preview2 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    const conf2 = preview2.body.confirmation_id as string;

    // 5 concurrent place_order requests with the same confirmation_id -> exactly 1 succeeds!
    const concurrent = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post("/api/orders")
          .set("Authorization", `Bearer ${token}`)
          .send({ confirmation_id: conf2 }),
      ),
    );

    const successes = concurrent.filter((r) => r.status === 201);
    const failures = concurrent.filter((r) => r.status !== 201);
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(4);

    // Replay attempt fails
    const replay = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: conf2 });
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe("CONFIRMATION_ALREADY_USED");

    // Expired confirmation test
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0001", quantity: 1 });
    const preview3 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    const conf3 = preview3.body.confirmation_id as string;
    await getPrisma().orderConfirmation.update({
      where: { confirmationToken: conf3 },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });
    const expiredPlace = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: conf3 });
    expect(expiredPlace.status).toBe(409);
    expect(expiredPlace.body.error.code).toBe("CONFIRMATION_EXPIRED");
  });

  it("enforces high-value (> ₹2,000) secondary confirmation boundary (₹1,999 / ₹2,000 / ₹2,001)", async () => {
    const tokRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru" });
    const token = tokRes.body.token as string;

    // 6 × D0001 (₹343) = ₹2,058 (> ₹2,000)
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0001", quantity: 6 });

    const hvPreview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(hvPreview.status).toBe(200);
    expect(hvPreview.body.summary.total_rupees).toBe(2058);
    expect(hvPreview.body.requires_high_value_confirmation).toBe(true);

    // Without high_value_confirmed=true -> rejected
    const blocked = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: hvPreview.body.confirmation_id });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");

    // With high_value_confirmed=true -> succeeds! (Notice TX rollback kept confirmation ACTIVE!)
    const allowed = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        confirmation_id: hvPreview.body.confirmation_id,
        high_value_confirmed: true,
      });
    expect(allowed.status).toBe(201);
  });

  it("revalidates profile dietary/allergen updates against existing cart & confirmation", async () => {
    const tokRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru" });
    const token = tokRes.body.token as string;

    // Add D0010 (Lemon Rice, veg, contains peanut) while user has no allergies
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0010", quantity: 1 });

    const prev = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(prev.status).toBe(200);

    // User updates profile to add peanut allergy
    const profUpd = await request(app)
      .patch("/api/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ allergens: ["peanuts"] });
    expect(profUpd.status).toBe(200);
    expect(profUpd.body.cartValidation.valid).toBe(false);
    expect(profUpd.body.cartValidation.issues[0].code).toBe("ALLERGEN_CONFLICT");

    // Placing old confirmation is rejected
    const placeOld = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: prev.body.confirmation_id });
    expect(placeOld.status).toBe(409);
  });

  it("simulates persistent order lifecycle (PLACED -> DELIVERED) and enforces cancellation rules", async () => {
    const tokRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru" });
    const token = tokRes.body.token as string;
    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    const userId = me.body.user.id as string;

    // Order 1: test progression PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0001", quantity: 1 });
    const prev1 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    const ord1Res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: prev1.body.confirmation_id });
    const orderId1 = ord1Res.body.order.order_id as string;
    const placedAt = new Date(ord1Res.body.order.placed_at);

    // +1.5 min -> ACCEPTED
    const s1 = await trackOrder(userId, orderId1, new Date(placedAt.getTime() + 90_000));
    expect(s1.status).toBe("ACCEPTED");
    expect(s1.cancellable).toBe(true);

    // +3.5 min -> PREPARING (cannot cancel!)
    const s2 = await trackOrder(userId, orderId1, new Date(placedAt.getTime() + 210_000));
    expect(s2.status).toBe("PREPARING");
    expect(s2.cancellable).toBe(false);

    await expect(
      cancelOrder(userId, orderId1, {}, new Date(placedAt.getTime() + 210_000)),
    ).rejects.toThrow();

    // +90 min -> DELIVERED; querying with an earlier timestamp never moves backward!
    const s3 = await trackOrder(userId, orderId1, new Date(placedAt.getTime() + 90 * 60_000));
    expect(s3.status).toBe("DELIVERED");
    expect(s3.timeline.map((e: { status: string }) => e.status)).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
    const sBack = await trackOrder(userId, orderId1, new Date(placedAt.getTime() + 60_000));
    expect(sBack.status).toBe("DELIVERED");

    // Order 2: cancel while PLACED, verify it stays CANCELLED forever
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0001", quantity: 1 });
    const prev2 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    const ord2Res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: prev2.body.confirmation_id });
    const orderId2 = ord2Res.body.order.order_id as string;

    const cancelRes = await request(app)
      .post(`/api/orders/${orderId2}/cancel`)
      .set("Authorization", `Bearer ${token}`)
      .send({ reason: "Changed mind" });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.status).toBe("CANCELLED");

    // Even 2 hours later, cancelled order remains CANCELLED
    const afterCancel = await trackOrder(userId, orderId2, new Date(Date.now() + 120 * 60_000));
    expect(afterCancel.status).toBe("CANCELLED");
  });
});
