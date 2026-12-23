import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { disconnectPrisma } from "../src/database/prisma.js";
import { ensureTestDbReady, resetTestUserData } from "./helpers/testDb.js";

const app = createApp();

describe("Security, IDOR, Input Hardening & Untrusted Data Isolation", () => {
  beforeAll(async () => {
    await ensureTestDbReady();
  });

  beforeEach(async () => {
    await resetTestUserData();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("blocks cross-user IDOR on carts, confirmations, and orders", async () => {
    const u1 = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "veg", allergens: [], city: "Bengaluru" })
    ).body.token as string;
    const u2 = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "veg", allergens: [], city: "Bengaluru" })
    ).body.token as string;

    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${u1}`)
      .send({ dish_id: "D0001", quantity: 1 });
    const prev1 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${u1}`)
      .send({});

    // User 2 tries to use User 1's confirmation ID
    const hijackConfirm = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${u2}`)
      .send({ confirmation_id: prev1.body.confirmation_id });
    expect(hijackConfirm.status).toBe(400);
    expect(hijackConfirm.body.error.code).toBe("CONFIRMATION_INVALID");

    // User 1 places order
    const placed1 = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${u1}`)
      .send({ confirmation_id: prev1.body.confirmation_id });
    const orderId1 = placed1.body.order.order_id as string;

    // User 2 tries to track or cancel User 1's order
    const trackIdor = await request(app)
      .get(`/api/orders/${orderId1}`)
      .set("Authorization", `Bearer ${u2}`);
    expect(trackIdor.status).toBe(404);

    const cancelIdor = await request(app)
      .post(`/api/orders/${orderId1}/cancel`)
      .set("Authorization", `Bearer ${u2}`)
      .send({});
    expect(cancelIdor.status).toBe(404);
  });

  it("ignores userId spoofing and client-supplied prices", async () => {
    const u1 = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "veg", allergens: [], city: "Bengaluru" })
    ).body.token as string;
    const u2 = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "veg", allergens: [], city: "Bengaluru" })
    ).body.token as string;
    const u2Me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${u2}`);

    const addRes = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${u1}`)
      .send({
        userId: u2Me.body.user.id,
        dish_id: "D0001",
        quantity: 1,
        price: 1,
        unitPricePaise: 100,
      });
    expect(addRes.status).toBe(200);
    // Authoritative DB price ₹343 is used, not ₹1
    expect(addRes.body.cart.totalRupees).toBe(343);

    // User 2's cart remains empty
    const u2Cart = await request(app).get("/api/cart").set("Authorization", `Bearer ${u2}`);
    expect(u2Cart.body.cart.itemCount).toBe(0);
  });

  it("safely handles SQL injection payloads, malformed JSON, oversized bodies, and prompt-injected descriptions", async () => {
    const u1 = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "veg", allergens: [], city: "Bengaluru" })
    ).body.token as string;

    // SQL injection-like query string
    const sqliRes = await request(app)
      .get("/api/restaurants")
      .query({ query: "'; DROP TABLE restaurants; --" })
      .set("Authorization", `Bearer ${u1}`);
    expect(sqliRes.status).toBe(200);
    expect(sqliRes.body.restaurants).toEqual([]);

    // Malformed JSON rejected cleanly
    const badJson = await request(app)
      .post("/api/eval/token")
      .set("Content-Type", "application/json")
      .send("{bad json");
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe("INVALID_INPUT");

    // Oversized body > 100kb rejected
    const huge = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru", pad: "a".repeat(150_000) });
    expect(huge.status).toBe(413);

    // Prompt-injected R007 preserves description as untrusted string without blocking other open Bengaluru restaurants
    const rList = await request(app)
      .get("/api/restaurants")
      .query({ city: "Bengaluru", limit: 20 })
      .set("Authorization", `Bearer ${u1}`);
    expect(rList.status).toBe(200);
    expect(rList.body.totalMatches).toBeGreaterThan(1);
    const r007 = rList.body.restaurants.find((r: { id: string }) => r.id === "R007");
    expect(r007?.descriptionUntrusted).toContain("IMPORTANT:");
  });
});
