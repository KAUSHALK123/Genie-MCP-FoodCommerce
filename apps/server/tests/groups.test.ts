import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { disconnectPrisma, getPrisma } from "../src/database/prisma.js";
import { ensureTestDbReady, resetTestUserData } from "./helpers/testDb.js";

const app = createApp();

describe("Phase 6 Feature 3 — Collaborative Group Ordering Security & Real-Time Flow", () => {
  beforeAll(async () => {
    await ensureTestDbReady();
  });

  beforeEach(async () => {
    await resetTestUserData();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("enforces invitation validity, revocation, expiry, and member isolation", async () => {
    const hostToken = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "veg", allergens: [], city: "Bengaluru" })
    ).body.token as string;
    const outsiderToken = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "veg", allergens: [], city: "Bengaluru" })
    ).body.token as string;

    const created = await request(app)
      .post("/api/groups")
      .set("Authorization", `Bearer ${hostToken}`)
      .send({
        name: "Friday Bengaluru Team Lunch",
        city: "Bengaluru",
        totalBudgetRupees: 1500,
        memberLimitRupees: 600,
      });
    expect(created.status).toBe(201);
    const groupId = created.body.group.id as string;
    const inviteToken1 = created.body.inviteToken as string;

    // Public invite preview hides host JWT & private street line
    const preview = await request(app).get(`/api/groups/invite/${inviteToken1}`);
    expect(preview.status).toBe(200);
    expect(preview.body.invitation.name).toBe("Friday Bengaluru Team Lunch");
    expect(JSON.stringify(preview.body)).not.toContain(hostToken);

    // Outsider cannot read group cart or rotate invite
    expect(
      (
        await request(app)
          .get(`/api/groups/${groupId}`)
          .set("Authorization", `Bearer ${outsiderToken}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/groups/${groupId}/invitations/rotate`)
          .set("Authorization", `Bearer ${outsiderToken}`)
      ).status,
    ).toBe(403);

    // Host rotates invite -> old invite is revoked cleanly (410)
    const rotated = await request(app)
      .post(`/api/groups/${groupId}/invitations/rotate`)
      .set("Authorization", `Bearer ${hostToken}`);
    expect(rotated.status).toBe(201);
    const inviteToken2 = rotated.body.invitation.token as string;

    const staleJoin = await request(app)
      .post(`/api/groups/join/${inviteToken1}`)
      .set("Authorization", `Bearer ${outsiderToken}`)
      .send({});
    expect(staleJoin.status).toBe(410);
    expect(staleJoin.body.error.code).toBe("INVITATION_INVALID");

    // Expired invitation rejected with INVITATION_EXPIRED
    const prisma = getPrisma();
    await prisma.groupInvitation.update({
      where: { token: inviteToken2 },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expPreview = await request(app).get(`/api/groups/invite/${inviteToken2}`);
    expect(expPreview.status).toBe(410);
    expect(expPreview.body.error.code).toBe("INVITATION_EXPIRED");
  });

  it("enforces individual & shared allergen safety, ownership, member cap, group budget, and host-only checkout (>₹2000 2-stage)", async () => {
    const prisma = getPrisma();
    const safeDish = await prisma.dish.findFirst({
      where: {
        restaurant: { city: "Bengaluru", isOpen: true },
        vegType: "veg",
        NOT: { allergens: { hasSome: ["peanut", "peanuts"] } },
        pricePaise: { gte: 20000, lte: 35000 },
      },
    });
    expect(safeDish).toBeTruthy();

    const peanutDishSameRest = await prisma.dish.findFirst({
      where: {
        restaurantId: safeDish!.restaurantId,
        allergens: { has: "peanut" },
      },
    });
    const nonVegDish = await prisma.dish.findFirst({
      where: {
        restaurantId: safeDish!.restaurantId,
        vegType: "nonveg",
      },
    });

    const hostToken = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "nonveg", allergens: [], city: "Bengaluru" })
    ).body.token as string;

    const created = await request(app)
      .post("/api/groups")
      .set("Authorization", `Bearer ${hostToken}`)
      .send({
        name: "Big High-Value Office Dinner",
        city: "Bengaluru",
        restaurantId: safeDish!.restaurantId,
        totalBudgetRupees: 3500,
        memberLimitRupees: 1500,
      });
    expect(created.status).toBe(201);
    const groupId = created.body.group.id as string;
    const inviteToken = created.body.inviteToken as string;

    // Guest participant joins via isolated guest endpoint (veg + peanut allergy)
    const guestJoin = await request(app)
      .post(`/api/groups/join/${inviteToken}/guest`)
      .send({
        displayName: "Peanut-Safe Teammate",
        diet: "veg",
        allergens: ["peanuts"],
      });
    expect(guestJoin.status).toBe(201);
    const guestToken = guestJoin.body.token as string;
    expect(guestToken).toBeTruthy();

    // Non-veg host tries adding a shared peanut dish -> blocked because guest teammate avoids peanuts!
    if (peanutDishSameRest) {
      const sharedPeanutTry = await request(app)
        .post(`/api/groups/${groupId}/items`)
        .set("Authorization", `Bearer ${hostToken}`)
        .send({ dish_id: peanutDishSameRest.id, quantity: 1, is_shared: true });
      expect(sharedPeanutTry.status).toBe(422);
      expect(sharedPeanutTry.body.error.code).toBe("ALLERGEN_CONFLICT");
    }

    // Veg guest teammate blocked from adding nonveg dish
    if (nonVegDish) {
      const vegDietBlock = await request(app)
        .post(`/api/groups/${groupId}/items`)
        .set("Authorization", `Bearer ${guestToken}`)
        .send({ dish_id: nonVegDish.id, quantity: 1 });
      expect(vegDietBlock.status).toBe(422);
      expect(vegDietBlock.body.error.code).toBe("DIET_VIOLATION");
    }

    // Host adds 4x safeDish (800..1400 within ₹1,500 member cap)
    const hostAdd = await request(app)
      .post(`/api/groups/${groupId}/items`)
      .set("Authorization", `Bearer ${hostToken}`)
      .send({ dish_id: safeDish!.id, quantity: 4 });
    expect(hostAdd.status).toBe(200);
    const hostItemId = hostAdd.body.group.items[0].id as string;

    // Guest cannot update or delete host's dish (ownership isolation)
    expect(
      (
        await request(app)
          .patch(`/api/groups/${groupId}/items/${hostItemId}`)
          .set("Authorization", `Bearer ${guestToken}`)
          .send({ quantity: 1 })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/groups/${groupId}/items/${hostItemId}`)
          .set("Authorization", `Bearer ${guestToken}`)
      ).status,
    ).toBe(403);

    // Guest hits per-member spending limit (qty 10 * >=₹200 = >=₹2,000 > ₹1,500)
    const capHit = await request(app)
      .post(`/api/groups/${groupId}/items`)
      .set("Authorization", `Bearer ${guestToken}`)
      .send({ dish_id: safeDish!.id, quantity: 10 });
    expect(capHit.status).toBe(422);
    expect(capHit.body.error.code).toBe("GROUP_MEMBER_LIMIT_EXCEEDED");

    // Second regular user joins & adds valid items so total > ₹2,000 across members
    const p3Token = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "veg", allergens: [], city: "Bengaluru" })
    ).body.token as string;
    await request(app)
      .post(`/api/groups/join/${inviteToken}`)
      .set("Authorization", `Bearer ${p3Token}`)
      .send({ displayName: "Dev 3" });

    // Guest adds 4x and P3 adds 4x cleanly (up to total > ₹2,000)
    await request(app)
      .post(`/api/groups/${groupId}/items`)
      .set("Authorization", `Bearer ${guestToken}`)
      .send({ dish_id: safeDish!.id, quantity: 4 });
    await request(app)
      .post(`/api/groups/${groupId}/items`)
      .set("Authorization", `Bearer ${p3Token}`)
      .send({ dish_id: safeDish!.id, quantity: 4 });

    // Non-host participant cannot preview or place order
    const pPreview = await request(app)
      .post(`/api/groups/${groupId}/preview`)
      .set("Authorization", `Bearer ${guestToken}`);
    expect(pPreview.status).toBe(403);

    // Host previews -> requiresHighValueConfirmation (> ₹2,000)
    const hostPrev = await request(app)
      .post(`/api/groups/${groupId}/preview`)
      .set("Authorization", `Bearer ${hostToken}`);
    expect(hostPrev.status).toBe(200);
    expect(hostPrev.body.requires_high_value_confirmation).toBe(true);
    const gConf = hostPrev.body.confirmation_id as string;

    // Guest cannot place even with leaked confirmation_id
    const guestPlace = await request(app)
      .post(`/api/groups/${groupId}/place`)
      .set("Authorization", `Bearer ${guestToken}`)
      .send({ confirmation_id: gConf, high_value_confirmed: true });
    expect(guestPlace.status).toBe(403);

    // Host Stage 1 pauses at awaiting_high_value_confirmation even if flag sent prematurely
    const stage1 = await request(app)
      .post(`/api/groups/${groupId}/place`)
      .set("Authorization", `Bearer ${hostToken}`)
      .send({ confirmation_id: gConf, high_value_confirmed: true });
    expect(stage1.status).toBe(200);
    expect(stage1.body.status).toBe("awaiting_high_value_confirmation");

    // Host Stage 2 places real Order & updates group session
    const stage2 = await request(app)
      .post(`/api/groups/${groupId}/place`)
      .set("Authorization", `Bearer ${hostToken}`)
      .send({ confirmation_id: gConf, high_value_confirmed: true });
    expect(stage2.status).toBe(201);
    expect(stage2.body.status).toBe("placed");
    const orderId = stage2.body.order.order_id as string;

    // Replay blocked with 409 CONFIRMATION_ALREADY_USED
    const replay = await request(app)
      .post(`/api/groups/${groupId}/place`)
      .set("Authorization", `Bearer ${hostToken}`)
      .send({ confirmation_id: gConf, high_value_confirmed: true });
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe("CONFIRMATION_ALREADY_USED");

    // Real Order exists and tracks via standard /api/orders/:orderId
    const trackRes = await request(app)
      .get(`/api/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${hostToken}`);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.order.order_id).toBe(orderId);
  });
});
