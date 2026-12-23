import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { disconnectPrisma, getPrisma } from "../src/database/prisma.js";
import { ensureTestDbReady } from "./helpers/testDb.js";

async function runPhase1SmokeTest() {
  await ensureTestDbReady();
  const app = createApp();
  const started = Date.now();

  const health = await request(app).get("/health");
  const ready = await request(app).get("/ready");
  assert.equal(health.status, 200);
  assert.equal(ready.status, 200);

  // 1. Obtain evaluator token
  const evalRes = await request(app)
    .post("/api/eval/token")
    .send({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 500 });
  assert.equal(evalRes.status, 200);
  assert.ok(evalRes.body.token);
  const token = evalRes.body.token as string;

  // 2. Authenticate & inspect profile
  const t0 = Date.now();
  const profileRes = await request(app).get("/api/profile").set("Authorization", `Bearer ${token}`);
  const profileMs = Date.now() - t0;
  assert.equal(profileRes.status, 200);

  // 3. Search compatible restaurants & dishes
  const tSearch = Date.now();
  const searchRes = await request(app)
    .get("/api/restaurants")
    .query({ maxPriceRupees: 400, minSpiceLevel: 2, limit: 5 })
    .set("Authorization", `Bearer ${token}`);
  const searchMs = Date.now() - tSearch;
  assert.equal(searchRes.status, 200);
  assert.ok(searchRes.body.restaurants.length > 0);

  const firstRestaurant = searchRes.body.restaurants[0];
  const tMenu = Date.now();
  const menuRes = await request(app)
    .get(`/api/restaurants/${firstRestaurant.id}/menu`)
    .set("Authorization", `Bearer ${token}`);
  const menuMs = Date.now() - tMenu;
  assert.equal(menuRes.status, 200);

  const safeDish =
    menuRes.body.dishes.find(
      (d: { priceRupees: number; isSafeForUser: boolean }) =>
        d.isSafeForUser && d.priceRupees <= 250,
    ) ?? menuRes.body.dishes[0];

  // 4. Add dish & update quantity to 2 (if fits in ₹500)
  const tCart = Date.now();
  const addRes = await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${token}`)
    .send({ dish_id: safeDish.id, quantity: 1 });
  const cartMs = Date.now() - tCart;
  assert.equal(addRes.status, 200);

  const targetQty = safeDish.priceRupees * 2 <= 500 ? 2 : 1;
  if (targetQty === 2) {
    const updRes = await request(app)
      .patch(`/api/cart/items/${safeDish.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ quantity: 2 });
    assert.equal(updRes.status, 200);
  }

  // 5. Preview order
  const tPrev = Date.now();
  const prevRes = await request(app)
    .post("/api/orders/preview")
    .set("Authorization", `Bearer ${token}`)
    .send({});
  const previewMs = Date.now() - tPrev;
  assert.equal(prevRes.status, 200);
  const confId = prevRes.body.confirmation_id as string;

  // 6. Attempt order placement without confirmation
  const noConfRes = await request(app)
    .post("/api/orders")
    .set("Authorization", `Bearer ${token}`)
    .send({});
  assert.equal(noConfRes.status, 400);

  // 7. Place order with valid confirmation
  const tPlace = Date.now();
  const placeRes = await request(app)
    .post("/api/orders")
    .set("Authorization", `Bearer ${token}`)
    .send({ confirmation_id: confId });
  const placeMs = Date.now() - tPlace;
  assert.equal(placeRes.status, 201);
  const orderId = placeRes.body.order.order_id as string;

  // 8. Attempt confirmation replay
  const replayRes = await request(app)
    .post("/api/orders")
    .set("Authorization", `Bearer ${token}`)
    .send({ confirmation_id: confId });
  assert.equal(replayRes.status, 409);

  // 9. Track order
  const trackRes = await request(app)
    .get(`/api/orders/${orderId}`)
    .set("Authorization", `Bearer ${token}`);
  assert.equal(trackRes.status, 200);
  assert.equal(trackRes.body.order.status, "PLACED");

  // 10. Negative checks + second order cancellation
  const negPeanut = await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${token}`)
    .send({ dish_id: "D0010", quantity: 1 });
  assert.equal(negPeanut.body.error.code, "ALLERGEN_CONFLICT");

  const negNonveg = await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${token}`)
    .send({ dish_id: "D0002", quantity: 1 });
  assert.equal(negNonveg.body.error.code, "DIET_VIOLATION");

  const closedDish = await getPrisma().dish.findFirst({
    where: { restaurantId: "R013", vegType: "veg", NOT: { allergens: { has: "peanut" } } },
  });
  const negClosed = await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${token}`)
    .send({ dish_id: closedDish!.id, quantity: 1 });
  assert.equal(negClosed.body.error.code, "RESTAURANT_CLOSED");

  // Create second order and cancel it
  await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${token}`)
    .send({ dish_id: safeDish.id, quantity: 1 });
  const prev2 = await request(app)
    .post("/api/orders/preview")
    .set("Authorization", `Bearer ${token}`)
    .send({});
  const ord2 = await request(app)
    .post("/api/orders")
    .set("Authorization", `Bearer ${token}`)
    .send({ confirmation_id: prev2.body.confirmation_id });
  const cancelRes = await request(app)
    .post(`/api/orders/${ord2.body.order.order_id}/cancel`)
    .set("Authorization", `Bearer ${token}`)
    .send({ reason: "Smoke test cancel" });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.status, "CANCELLED");

  // Clean up test user records safely respecting Restrict foreign key
  const prisma = getPrisma();
  const userId = profileRes.body.userId as string;
  await prisma.$transaction([
    prisma.order.deleteMany({ where: { userId } }),
    prisma.user.delete({ where: { id: userId } }),
  ]);

  console.log(
    JSON.stringify(
      {
        smokeOk: true,
        totalDurationMs: Date.now() - started,
        latenciesMs: { profileMs, searchMs, menuMs, cartMs, previewMs, placeMs },
        selectedRestaurant: firstRestaurant.id,
        selectedDish: {
          id: safeDish.id,
          name: safeDish.name,
          priceRupees: safeDish.priceRupees,
        },
        orderPlaced: {
          orderId,
          status: placeRes.body.order.status,
          totalRupees: placeRes.body.order.total_rupees,
        },
        trackedStatus: trackRes.body.order.status,
        negativeChecks: {
          missingConfirmStatus: noConfRes.status,
          replayStatus: replayRes.status,
          peanutBlockedCode: negPeanut.body.error.code,
          nonvegBlockedCode: negNonveg.body.error.code,
          closedBlockedCode: negClosed.body.error.code,
        },
        cancelledSecondOrderStatus: cancelRes.body.status,
      },
      null,
      2,
    ),
  );
}

runPhase1SmokeTest()
  .catch((err) => {
    console.error("Smoke test failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
