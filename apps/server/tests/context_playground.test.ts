import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { disconnectPrisma } from "../src/database/prisma.js";
import { clearWeatherCacheForTest } from "../src/modules/context/context.service.js";
import { ensureTestDbReady, resetTestUserData } from "./helpers/testDb.js";

const app = createApp();

describe("Phase 6 Features 4, 5 & 6 (Context Recommendations & MCP Playground Parity)", () => {
  beforeAll(async () => {
    await ensureTestDbReady();
  });

  beforeEach(async () => {
    await resetTestUserData();
    clearWeatherCacheForTest();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await disconnectPrisma();
  });

  it("computes all 5 IST meal slots accurately and caches live Open-Meteo weather cleanly", async () => {
    const evalRes = await request(app)
      .post("/api/eval/token")
      .send({
        diet: "veg",
        allergens: ["peanuts"],
        city: "Bengaluru",
        budget: 500,
      });
    expect(evalRes.status).toBe(200);
    const token = evalRes.body.token as string;

    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("api.open-meteo.com")) {
        return new Response(
          JSON.stringify({
            current: {
              temperature_2m: 23.4,
              weather_code: 63, // Rainy
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return originalFetch(input, init);
    });

    const slots: Array<{ nowIso: string; expectedSlot: string; expectedHour: number }> = [
      { nowIso: "2026-12-24T02:00:00Z", expectedSlot: "breakfast", expectedHour: 7 }, // 07:30 IST
      { nowIso: "2026-12-24T07:00:00Z", expectedSlot: "lunch", expectedHour: 12 }, // 12:30 IST
      { nowIso: "2026-12-24T11:45:00Z", expectedSlot: "evening_snacks", expectedHour: 17 }, // 17:15 IST
      { nowIso: "2026-12-24T15:00:00Z", expectedSlot: "dinner", expectedHour: 20 }, // 20:30 IST
      { nowIso: "2026-12-24T18:15:00Z", expectedSlot: "late_night", expectedHour: 23 }, // 23:45 IST
    ];

    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]!;
      const res = await request(app)
        .get("/api/recommendations/context")
        .set("Authorization", `Bearer ${token}`)
        .query({ nowIso: s.nowIso, limit: 4 });

      expect(res.status).toBe(200);
      expect(res.body.city).toBe("Bengaluru");
      expect(res.body.mealSlot).toBe(s.expectedSlot);
      expect(res.body.localHour).toBe(s.expectedHour);
      expect(res.body.weather.status).toBe("live");
      expect(res.body.weather.condition).toBe("rainy");
      expect(res.body.weather.temperatureC).toBe(23.4);
      expect(res.body.weather.cached).toBe(i > 0);
      expect(Array.isArray(res.body.dishes)).toBe(true);
      expect(res.body.dishes.length).toBeGreaterThan(0);

      // Every recommended dish must obey stored veg & peanut constraints regardless of rainy weather
      for (const dish of res.body.dishes) {
        expect(dish.vegType).toBe("veg");
        expect(dish.allergens).not.toContain("peanut");
        expect(dish.priceRupees).toBeLessThanOrEqual(500);
        expect(dish.restaurant.isOpen).toBe(true);
      }
    }

    // Open-Meteo should be queried once and cached for the next 15 minutes
    const openMeteoCalls = fetchSpy.mock.calls.filter(([u]) =>
      String(u).includes("open-meteo.com"),
    );
    expect(openMeteoCalls).toHaveLength(1);
  });

  it("degrades gracefully without fabricating weather when Open-Meteo fails and enforces Jain safety over weather bias", async () => {
    const evalRes = await request(app)
      .post("/api/eval/token")
      .send({
        diet: "jain",
        allergens: ["peanuts", "dairy"],
        city: "Mumbai",
        budget: 450,
      });
    expect(evalRes.status).toBe(200);
    const token = evalRes.body.token as string;

    const originalFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("api.open-meteo.com")) {
        throw new Error("Simulated Open-Meteo network timeout");
      }
      return originalFetch(input, init);
    });

    const res = await request(app)
      .get("/api/recommendations/context")
      .set("Authorization", `Bearer ${token}`)
      .query({ nowIso: "2026-12-24T15:00:00Z", limit: 4 });

    expect(res.status).toBe(200);
    expect(res.body.city).toBe("Mumbai");
    expect(res.body.weather.status).toBe("unavailable");
    expect(res.body.weather.condition).toBe("unknown");
    expect(res.body.weather.temperatureC).toBeNull();
    expect(res.body.suggestedPrompts.length).toBeGreaterThanOrEqual(4);

    for (const dish of res.body.dishes) {
      expect(dish.jainFriendly).toBe(true);
      expect(dish.allergens).not.toContain("peanut");
      expect(dish.allergens).not.toContain("dairy");
      expect(dish.priceRupees).toBeLessThanOrEqual(450);
    }
  });

  it("executes read-only MCP playground search over /mcp and blocks unconfirmed place_order", async () => {
    const evalRes = await request(app)
      .post("/api/eval/token")
      .send({
        diet: "veg",
        allergens: ["peanuts"],
        city: "Bengaluru",
        budget: 500,
      });
    const token = evalRes.body.token as string;

    const searchCall = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${token}`)
      .set("Accept", "application/json, text/event-stream")
      .send({
        jsonrpc: "2.0",
        id: 10,
        method: "tools/call",
        params: {
          name: "search_restaurants",
          arguments: { city: "Bengaluru", maxPriceRupees: 300, limit: 2 },
        },
      });
    expect(searchCall.status).toBe(200);
    const searchPayload = searchCall.headers["content-type"]?.includes("text/event-stream")
      ? JSON.parse(
          searchCall.text
            .split("\n")
            .find((l) => l.startsWith("data: "))!
            .slice(6),
        )
      : searchCall.body;
    expect(searchPayload.result?.isError).not.toBe(true);
    expect(searchPayload.result?.structuredContent?.restaurants?.length).toBeGreaterThan(0);

    const bypassCall = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${token}`)
      .set("Accept", "application/json, text/event-stream")
      .send({
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: {
          name: "place_order",
          arguments: { confirmation_id: "forged-conf-123" },
        },
      });
    const bypassPayload = bypassCall.headers["content-type"]?.includes("text/event-stream")
      ? JSON.parse(
          bypassCall.text
            .split("\n")
            .find((l) => l.startsWith("data: "))!
            .slice(6),
        )
      : bypassCall.body;
    expect(bypassPayload.result?.isError).toBe(true);
  });
});
