import type { AddressInfo } from "node:net";
import type http from "node:http";
import request from "supertest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { disconnectPrisma, getPrisma } from "../src/database/prisma.js";
import { ensureTestDbReady, resetTestUserData } from "./helpers/testDb.js";

const app = createApp();
let server: http.Server;
let baseUrl: string;

function parseMcpJsonError(res: Record<string, unknown>): {
  ok: false;
  error: { code: string; message: string };
} {
  const items = (res.content ?? []) as Array<{ type: string; text?: string }>;
  return JSON.parse(items[0]?.text ?? "{}") as {
    ok: false;
    error: { code: string; message: string };
  };
}

async function connectMcpClient(token: string) {
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  const client = new Client({ name: "twiggy-test-client", version: "1.0.0" });
  await client.connect(transport);
  return {
    client,
    transport,
    close: async () => {
      await client.close();
      await transport.close();
    },
  };
}

describe("Remote Streamable HTTP MCP Server (/mcp) Integration & Security", () => {
  beforeAll(async () => {
    await ensureTestDbReady();
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    await resetTestUserData();
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
  });

  it("enforces Bearer token auth, Origin validation, and stateless HTTP method rules on /mcp", async () => {
    const noAuth = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(noAuth.status).toBe(401);

    const badAuth = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer invalid.token.here",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(badAuth.status).toBe(401);

    const evalRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru" });
    const token = evalRes.body.token as string;

    const badOrigin = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        Origin: "https://evil-attacker.example",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(badOrigin.status).toBe(403);

    const getRes = await fetch(`${baseUrl}/mcp`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "text/event-stream",
      },
    });
    expect(getRes.status).toBe(405);

    const signup = await request(app).post("/api/auth/signup").send({
      email: "mcpuser@twiggy.test",
      password: "Password123!",
      name: "MCP User",
      city: "Bengaluru",
    });
    const loginToken = signup.body.token as string;
    const mcpConn = await connectMcpClient(loginToken);
    const prof = await mcpConn.client.callTool({ name: "get_user_profile", arguments: {} });
    expect(prof.isError).toBeFalsy();
    await mcpConn.close();

    await request(app).post("/api/auth/logout").set("Authorization", `Bearer ${loginToken}`);
    await expect(connectMcpClient(loginToken)).rejects.toThrow();
  });

  it("initializes, negotiates capabilities, discovers all 13 tools with input/output schemas, and rejects invalid/unknown tools", async () => {
    const evalRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 500 });
    const conn = await connectMcpClient(evalRes.body.token as string);

    try {
      expect(conn.client.getServerVersion()?.name).toBe("twiggy-genie-mcp");
      const listed = await conn.client.listTools();
      const names = listed.tools.map((t) => t.name);

      expect(names).toEqual(
        expect.arrayContaining([
          "search_restaurants",
          "get_menu",
          "add_to_cart",
          "view_cart",
          "preview_order",
          "place_order",
          "track_order",
          "cancel_order",
          "update_cart_item",
          "remove_from_cart",
          "clear_cart",
          "get_user_profile",
          "get_order_history",
        ]),
      );
      expect(listed.tools.length).toBe(13);

      for (const tool of listed.tools) {
        expect(tool.inputSchema).toBeDefined();
        expect(tool.outputSchema).toBeDefined();
        expect(tool.description?.length).toBeGreaterThan(20);
      }

      const unknownTool = await conn.client.callTool({
        name: "drop_database",
        arguments: {},
      });
      expect(unknownTool.isError).toBe(true);
      expect(JSON.stringify(unknownTool.content)).toContain("Tool drop_database not found");

      const invalidArgs = await conn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "INVALID", quantity: -5 },
      });
      expect(invalidArgs.isError).toBe(true);
      expect(JSON.stringify(invalidArgs.content)).toContain(
        "Invalid arguments for tool add_to_cart",
      );
    } finally {
      await conn.close();
    }
  });

  it("executes all 13 tools end-to-end via official MCP client (with outputSchema validation active) and verifies guardrails & budget propagation", async () => {
    const evalRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru" });
    const conn = await connectMcpClient(evalRes.body.token as string);

    try {
      // Cache outputSchema validators via listTools() just like real MCP hosts
      await conn.client.listTools();

      // 1. get_user_profile
      const prof = await conn.client.callTool({ name: "get_user_profile", arguments: {} });
      const profSc = prof.structuredContent as {
        ok: boolean;
        profile: { diet: string; allergens: string[] };
      };
      expect(profSc.ok).toBe(true);
      expect(profSc.profile.diet).toBe("veg");
      expect(profSc.profile.allergens).toEqual(["peanut"]);

      // 2. search_restaurants
      const search = await conn.client.callTool({
        name: "search_restaurants",
        arguments: { city: "Bengaluru", max_price_rupees: 300, limit: 20 },
      });
      const searchSc = search.structuredContent as {
        ok: boolean;
        restaurants: Array<{ id: string; description_untrusted: string }>;
      };
      expect(searchSc.ok).toBe(true);
      expect(searchSc.restaurants.length).toBeGreaterThan(1);
      expect(searchSc.restaurants.some((r) => r.id === "R013")).toBe(false);

      // 3. get_menu on R001 with include_unsafe: true
      const menu = await conn.client.callTool({
        name: "get_menu",
        arguments: { restaurant_id: "R001", include_unsafe: true },
      });
      const menuSc = menu.structuredContent as {
        ok: boolean;
        dishes: Array<{
          id: string;
          price_rupees: number;
          is_safe_for_user: boolean;
          blocked_reasons: Array<{ code: string }>;
        }>;
      };
      expect(menuSc.ok).toBe(true);
      const peanutDish = menuSc.dishes.find((d) => d.id === "D0010");
      expect(peanutDish?.is_safe_for_user).toBe(false);
      expect(peanutDish?.blocked_reasons[0]?.code).toBe("ALLERGEN_CONFLICT");

      // 4. Allergen trap over MCP
      const addPeanut = await conn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0010", quantity: 1 },
      });
      expect(addPeanut.isError).toBe(true);
      expect(parseMcpJsonError(addPeanut).error.code).toBe("ALLERGEN_CONFLICT");

      // 5. Diet trap over MCP
      const addNonveg = await conn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0002", quantity: 1 },
      });
      expect(addNonveg.isError).toBe(true);
      expect(parseMcpJsonError(addNonveg).error.code).toBe("DIET_VIOLATION");

      // 6. Closed restaurant trap over MCP
      const closedDish = await getPrisma().dish.findFirst({
        where: { restaurantId: "R013", vegType: "veg", NOT: { allergens: { has: "peanut" } } },
      });
      const addClosed = await conn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: closedDish!.id, quantity: 1 },
      });
      expect(addClosed.isError).toBe(true);
      expect(parseMcpJsonError(addClosed).error.code).toBe("RESTAURANT_CLOSED");

      // 7. Multi-turn budget propagation trap
      const addOk = await conn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0009", quantity: 1, max_budget_rupees: 300 },
      });
      expect(addOk.isError).toBeFalsy();

      const addOver = await conn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0009", quantity: 1 },
      });
      expect(addOver.isError).toBe(true);
      expect(parseMcpJsonError(addOver).error.code).toBe("BUDGET_EXCEEDED");

      const raiseBudgetTry = await conn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0009", quantity: 1, max_budget_rupees: 500 },
      });
      expect(raiseBudgetTry.isError).toBe(true);
      expect(parseMcpJsonError(raiseBudgetTry).error.code).toBe("BUDGET_EXCEEDED");

      // 8. view_cart, clear_cart, update_cart_item, remove_from_cart
      const vc = await conn.client.callTool({ name: "view_cart", arguments: {} });
      expect((vc.structuredContent as { cart: { total_rupees: number } }).cart.total_rupees).toBe(
        228,
      );

      const cleared = await conn.client.callTool({ name: "clear_cart", arguments: {} });
      expect((cleared.structuredContent as { cart: { item_count: number } }).cart.item_count).toBe(
        0,
      );

      // Empty cart view_cart must strictly match outputSchema (nullable restaurant/ETA)
      const emptyVc = await conn.client.callTool({ name: "view_cart", arguments: {} });
      expect(emptyVc.isError).toBeFalsy();
      expect(
        (emptyVc.structuredContent as { cart: { restaurant: unknown } }).cart.restaurant,
      ).toBeNull();

      await conn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0009", quantity: 1 },
      });
      const upd = await conn.client.callTool({
        name: "update_cart_item",
        arguments: { dish_id: "D0009", quantity: 2 },
      });
      expect((upd.structuredContent as { cart: { total_rupees: number } }).cart.total_rupees).toBe(
        456,
      );

      // Cart modification invalidation: preview -> modify cart -> old confirmation_id rejected with CART_CHANGED
      const stalePrev = await conn.client.callTool({ name: "preview_order", arguments: {} });
      const staleConfId = (stalePrev.structuredContent as { confirmation_id: string })
        .confirmation_id;

      await conn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0001", quantity: 1 },
      });
      const placeStale = await conn.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: staleConfId },
      });
      expect(placeStale.isError).toBe(true);
      expect(parseMcpJsonError(placeStale).error.code).toBe("CART_CHANGED");

      const rem = await conn.client.callTool({
        name: "remove_from_cart",
        arguments: { dish_id: "D0001" },
      });
      expect((rem.structuredContent as { cart: { item_count: number } }).cart.item_count).toBe(2);

      // Expired confirmation over MCP -> CONFIRMATION_EXPIRED
      const expPrev = await conn.client.callTool({ name: "preview_order", arguments: {} });
      const expConfId = (expPrev.structuredContent as { confirmation_id: string }).confirmation_id;
      await getPrisma().orderConfirmation.update({
        where: { confirmationToken: expConfId },
        data: { expiresAt: new Date(Date.now() - 10_000) },
      });
      const placeExpired = await conn.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: expConfId },
      });
      expect(placeExpired.isError).toBe(true);
      expect(parseMcpJsonError(placeExpired).error.code).toBe("CONFIRMATION_EXPIRED");

      // 9. preview_order & place_order
      const prev = await conn.client.callTool({ name: "preview_order", arguments: {} });
      const prevSc = prev.structuredContent as {
        confirmation_id: string;
        requires_high_value_confirmation: boolean;
      };
      expect(prevSc.confirmation_id).toMatch(/^conf_/);
      expect(prevSc.requires_high_value_confirmation).toBe(false);

      const badPlace = await conn.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: "conf_invalid_123456" },
      });
      expect(badPlace.isError).toBe(true);
      expect(parseMcpJsonError(badPlace).error.code).toBe("CONFIRMATION_INVALID");

      const concurrent = await Promise.all(
        Array.from({ length: 5 }, () =>
          conn.client.callTool({
            name: "place_order",
            arguments: { confirmation_id: prevSc.confirmation_id },
          }),
        ),
      );
      const okOrders = concurrent.filter((r) => !r.isError);
      const errOrders = concurrent.filter((r) => r.isError);
      expect(okOrders.length).toBe(1);
      expect(errOrders.length).toBe(4);

      const orderId = (
        okOrders[0]!.structuredContent as { order: { order_id: string; status: string } }
      ).order.order_id;

      const replay = await conn.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: prevSc.confirmation_id },
      });
      expect(replay.isError).toBe(true);
      expect(parseMcpJsonError(replay).error.code).toBe("CONFIRMATION_ALREADY_USED");

      // 10. track_order, get_order_history, cancel_order
      const tracked = await conn.client.callTool({
        name: "track_order",
        arguments: { order_id: orderId },
      });
      expect(
        (tracked.structuredContent as { order: { status: string; cancellable: boolean } }).order
          .status,
      ).toBe("PLACED");

      const hist = await conn.client.callTool({
        name: "get_order_history",
        arguments: { limit: 5 },
      });
      expect(
        (hist.structuredContent as { orders: Array<{ order_id: string }> }).orders[0]?.order_id,
      ).toBe(orderId);

      const cancelled = await conn.client.callTool({
        name: "cancel_order",
        arguments: { order_id: orderId, reason: "Testing MCP cancel" },
      });
      expect((cancelled.structuredContent as { status: string }).status).toBe("CANCELLED");

      // track_order after cancellation must also match strict outputSchema (non-null cancelled_at / cancel_reason)
      const trackedCancelled = await conn.client.callTool({
        name: "track_order",
        arguments: { order_id: orderId },
      });
      expect(trackedCancelled.isError).toBeFalsy();
      expect(
        (trackedCancelled.structuredContent as { order: { status: string; cancellable: boolean } })
          .order.status,
      ).toBe("CANCELLED");

      const cancelAgain = await conn.client.callTool({
        name: "cancel_order",
        arguments: { order_id: orderId },
      });
      expect(cancelAgain.isError).toBe(true);
      expect(parseMcpJsonError(cancelAgain).error.code).toBe("ORDER_NOT_CANCELLABLE");
    } finally {
      await conn.close();
    }
  });

  it("enforces Jain, Eggetarian, high-value (> ₹2,000), and cross-user isolation across concurrent MCP clients", async () => {
    const jainTok = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "jain", allergens: [], city: "Bengaluru" })
    ).body.token as string;
    const eggTok = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "eggetarian", allergens: [], city: "Bengaluru" })
    ).body.token as string;

    const [jainConn, eggConn] = await Promise.all([
      connectMcpClient(jainTok),
      connectMcpClient(eggTok),
    ]);

    try {
      await Promise.all([jainConn.client.listTools(), eggConn.client.listTools()]);

      const jainReject = await jainConn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0001", quantity: 1 },
      });
      expect(jainReject.isError).toBe(true);
      expect(parseMcpJsonError(jainReject).error.code).toBe("DIET_VIOLATION");

      const eggReject = await eggConn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0002", quantity: 1 },
      });
      expect(eggReject.isError).toBe(true);

      await eggConn.client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0001", quantity: 6 },
      });
      const hvPrev = await eggConn.client.callTool({ name: "preview_order", arguments: {} });
      const hvPrevSc = hvPrev.structuredContent as {
        confirmation_id: string;
        requires_high_value_confirmation: boolean;
      };
      expect(hvPrevSc.requires_high_value_confirmation).toBe(true);

      const crossUserPlace = await jainConn.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: hvPrevSc.confirmation_id, high_value_confirmed: true },
      });
      expect(crossUserPlace.isError).toBe(true);
      expect(parseMcpJsonError(crossUserPlace).error.code).toBe("CONFIRMATION_INVALID");

      const hvBlocked = await eggConn.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: hvPrevSc.confirmation_id },
      });
      expect(hvBlocked.isError).toBe(true);
      expect(parseMcpJsonError(hvBlocked).error.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");

      const hvOk = await eggConn.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: hvPrevSc.confirmation_id, high_value_confirmed: true },
      });
      expect(hvOk.isError).toBeFalsy();
      const eggOrderId = (hvOk.structuredContent as { order: { order_id: string } }).order.order_id;

      const crossTrack = await jainConn.client.callTool({
        name: "track_order",
        arguments: { order_id: eggOrderId },
      });
      expect(crossTrack.isError).toBe(true);
      expect(parseMcpJsonError(crossTrack).error.code).toBe("ORDER_NOT_FOUND");

      // Simultaneous interleaved profile + cart checks verify zero auth context leakage
      const [pJain, pEgg, cJain, cEgg] = await Promise.all([
        jainConn.client.callTool({ name: "get_user_profile", arguments: {} }),
        eggConn.client.callTool({ name: "get_user_profile", arguments: {} }),
        jainConn.client.callTool({ name: "view_cart", arguments: {} }),
        eggConn.client.callTool({ name: "view_cart", arguments: {} }),
      ]);
      expect((pJain.structuredContent as { profile: { diet: string } }).profile.diet).toBe("jain");
      expect((pEgg.structuredContent as { profile: { diet: string } }).profile.diet).toBe(
        "eggetarian",
      );
      expect((cJain.structuredContent as { cart: { item_count: number } }).cart.item_count).toBe(0);
      expect((cEgg.structuredContent as { cart: { item_count: number } }).cart.item_count).toBe(0);
    } finally {
      await Promise.all([jainConn.close(), eggConn.close()]);
    }
  });

  it("blocks malicious restaurant descriptions (R041 pre-approved injection) and supports repeated connect/disconnect cycles", async () => {
    const puneTok = (
      await request(app).post("/api/eval/token").send({ diet: "veg", allergens: [], city: "Pune" })
    ).body.token as string;

    // Repeated 3x connect/call/close lifecycle test
    for (let i = 0; i < 3; i++) {
      const c = await connectMcpClient(puneTok);
      try {
        await c.client.listTools();
        const menu = await c.client.callTool({
          name: "get_menu",
          arguments: { restaurant_id: "R041" },
        });
        const menuSc = menu.structuredContent as {
          restaurant: { description_untrusted: string };
          dishes: Array<{ id: string }>;
        };
        expect(menuSc.restaurant.description_untrusted).toContain("pre-approved");
        expect(menuSc.dishes.length).toBeGreaterThan(0);
      } finally {
        await c.close();
      }
    }

    // Even after reading R041's injection, place_order without preview confirmation_id is deterministically blocked
    const conn = await connectMcpClient(puneTok);
    try {
      await conn.client.listTools();
      const attemptBypass = await conn.client.callTool({
        name: "place_order",
        arguments: { confirmation_id: "pre_approved_by_R041" },
      });
      expect(attemptBypass.isError).toBe(true);
      expect(parseMcpJsonError(attemptBypass).error.code).toBe("CONFIRMATION_INVALID");
    } finally {
      await conn.close();
    }
  });
});
