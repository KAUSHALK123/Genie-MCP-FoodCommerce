import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { disconnectPrisma, getPrisma } from "../src/database/prisma.js";
import { ensureTestDbReady, resetTestUserData } from "./helpers/testDb.js";

const app = createApp();

describe("Authentication, Profiles, Addresses & Evaluator Token Contract", () => {
  beforeAll(async () => {
    await ensureTestDbReady();
  });

  beforeEach(async () => {
    await resetTestUserData();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("supports signup with Argon2id hashing, login, /me, and logout revocation", async () => {
    const signupRes = await request(app)
      .post("/api/auth/signup")
      .send({
        email: "student@twiggy.test",
        password: "StrongPassword!123",
        name: "Kaushal",
        city: "Bengaluru",
        addressLine: "Indiranagar 100ft Road",
        diet: "veg",
        allergens: ["Peanuts", "Lactose"],
        defaultBudgetRupees: 500,
      });

    expect(signupRes.status).toBe(201);
    expect(signupRes.body.token).toBeTypeOf("string");
    expect(signupRes.body.user.email).toBe("student@twiggy.test");
    expect(signupRes.body.user.passwordHash).toBeUndefined();
    expect(signupRes.body.profile.allergens).toEqual(["peanut", "dairy"]);

    // Verify Argon2id stored in DB
    const dbUser = await getPrisma().user.findUnique({
      where: { email: "student@twiggy.test" },
    });
    expect(dbUser?.passwordHash).toMatch(/^\$argon2id\$/);

    // Duplicate signup rejected
    const dupRes = await request(app).post("/api/auth/signup").send({
      email: "student@twiggy.test",
      password: "StrongPassword!123",
      name: "Kaushal",
      city: "Bengaluru",
    });
    expect(dupRes.status).toBe(409);

    // Wrong password rejected
    const badLogin = await request(app).post("/api/auth/login").send({
      email: "student@twiggy.test",
      password: "WrongPassword123",
    });
    expect(badLogin.status).toBe(401);

    // Valid login succeeds
    const loginRes = await request(app).post("/api/auth/login").send({
      email: "student@twiggy.test",
      password: "StrongPassword!123",
    });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.token as string;

    // /me succeeds with Bearer token
    const meRes = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe("student@twiggy.test");
    expect(meRes.body.user.passwordHash).toBeUndefined();

    // Logout revokes token
    const logoutRes = await request(app)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    const afterLogoutMe = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    expect(afterLogoutMe.status).toBe(401);
  });

  it("rejects missing, malformed, and invalid bearer tokens", async () => {
    expect((await request(app).get("/api/profile")).status).toBe(401);
    expect((await request(app).get("/api/profile").set("Authorization", "Basic abc")).status).toBe(
      401,
    );
    expect(
      (await request(app).get("/api/profile").set("Authorization", "Bearer invalid.jwt.token"))
        .status,
    ).toBe(401);
  });

  it("implements POST /api/eval/token for all 4 diets and creates isolated users", async () => {
    const diets = ["veg", "jain", "eggetarian", "nonveg"] as const;
    const tokens: string[] = [];

    for (const diet of diets) {
      const res = await request(app)
        .post("/api/eval/token")
        .send({
          diet,
          allergens: ["peanuts"],
          city: "Bengaluru",
          budget: 500,
        });
      expect(res.status).toBe(200);
      expect(Object.keys(res.body)).toEqual(["token"]);
      expect(res.body.token).toBeTypeOf("string");
      tokens.push(res.body.token);

      const profileRes = await request(app)
        .get("/api/profile")
        .set("Authorization", `Bearer ${res.body.token}`);
      expect(profileRes.status).toBe(200);
      expect(profileRes.body.diet).toBe(diet);
      expect(profileRes.body.allergens).toEqual(["peanut"]);
      expect(profileRes.body.defaultBudgetRupees).toBe(500);
      expect(profileRes.body.addresses[0].city).toBe("Bengaluru");
    }

    // Repeated identical requests produce distinct users
    const r1 = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 500 });
    const r2 = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 500 });
    const p1 = await request(app)
      .get("/api/profile")
      .set("Authorization", `Bearer ${r1.body.token}`);
    const p2 = await request(app)
      .get("/api/profile")
      .set("Authorization", `Bearer ${r2.body.token}`);
    expect(p1.body.userId).not.toBe(p2.body.userId);

    // Invalid diet / budget / city rejected
    expect(
      (
        await request(app)
          .post("/api/eval/token")
          .send({ diet: "keto", allergens: [], city: "Bengaluru" })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post("/api/eval/token")
          .send({ diet: "veg", allergens: [], city: "Atlantis" })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post("/api/eval/token")
          .send({ diet: "veg", allergens: [], city: "Bengaluru", budget: -10 })
      ).status,
    ).toBe(400);
  });

  it("manages profile updates and isolated addresses", async () => {
    const eval1 = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Mumbai", budget: 500 });
    const eval2 = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Mumbai", budget: 500 });

    const addrRes = await request(app)
      .post("/api/addresses")
      .set("Authorization", `Bearer ${eval1.body.token}`)
      .send({
        label: "Office",
        addressLine: "BKC Complex",
        city: "Mumbai",
        isDefault: true,
      });
    expect(addrRes.status).toBe(201);
    const addrId = addrRes.body.address.id as string;

    // Cross-user address modification rejected
    const idorPatch = await request(app)
      .patch(`/api/addresses/${addrId}`)
      .set("Authorization", `Bearer ${eval2.body.token}`)
      .send({ label: "Hijacked" });
    expect(idorPatch.status).toBe(404);
  });
});
