import assert from "node:assert/strict";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createApp } from "../src/app.js";
import { disconnectPrisma, getPrisma } from "../src/database/prisma.js";
import { trackOrder } from "../src/modules/orders/order.service.js";
import { ensureTestDbReady } from "./helpers/testDb.js";

async function runPhase2McpSmoke() {
  await ensureTestDbReady();
  const app = createApp();
  let server: http.Server | undefined;

  const timings: Record<string, number> = {};
  const timed = async <T>(name: string, fn: () => Promise<T>): Promise<T> => {
    const t0 = Date.now();
    const res = await fn();
    timings[name] = Date.now() - t0;
    return res;
  };

  try {
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server!.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Step 1: Obtain fresh evaluator token
    const evalRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 500 });
    assert.equal(evalRes.status, 200);
    const token = evalRes.body.token as string;

    // Step 2-3: Connect & initialize official MCP Client over Streamable HTTP
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    const client = new Client({ name: "twiggy-phase2-smoke", version: "1.0.0" });
    await timed("initialize", () => client.connect(transport));

    try {
      // Step 4: Discover all tools
      const listed = await timed("listTools", () => client.listTools());
      assert.equal(listed.tools.length, 13);

      // Step 5: search_restaurants
      const searchRes = await timed("search_restaurants", () =>
        client.callTool({
          name: "search_restaurants",
          arguments: { max_price_rupees: 300, min_spice_level: 2, limit: 5 },
        }),
      );
      const restaurants = (searchRes.structuredContent as { restaurants: Array<{ id: string }> })
        .restaurants;
      assert.ok(restaurants.length > 0);
      const restaurantId = restaurants[0]!.id;

      // Step 6-7: get_menu & select compatible dish <= ₹240 so qty=2 fits ₹500
      const menuRes = await timed("get_menu", () =>
        client.callTool({
          name: "get_menu",
          arguments: { restaurant_id: restaurantId },
        }),
      );
      const dishes = (
        menuRes.structuredContent as {
          dishes: Array<{
            id: string;
            name: string;
            price_rupees: number;
            is_safe_for_user: boolean;
          }>;
        }
      ).dishes;
      const dish = dishes.find((d) => d.is_safe_for_user && d.price_rupees <= 240) ?? dishes[0]!;

      // Step 8: add_to_cart
      const addRes = await timed("add_to_cart", () =>
        client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: dish.id, quantity: 1 },
        }),
      );
      assert.equal(addRes.isError, undefined);

      // Step 9: view_cart
      const viewRes = await timed("view_cart", () =>
        client.callTool({ name: "view_cart", arguments: {} }),
      );
      assert.equal(
        (viewRes.structuredContent as { cart: { item_count: number } }).cart.item_count,
        1,
      );

      // Step 10: update_cart_item -> 2
      const updRes = await timed("update_cart_item", () =>
        client.callTool({
          name: "update_cart_item",
          arguments: { dish_id: dish.id, quantity: 2 },
        }),
      );
      assert.equal(
        (updRes.structuredContent as { cart: { item_count: number } }).cart.item_count,
        2,
      );

      // Step 11: preview_order
      const prevRes = await timed("preview_order", () =>
        client.callTool({ name: "preview_order", arguments: {} }),
      );
      const confirmationId = (prevRes.structuredContent as { confirmation_id: string })
        .confirmation_id;

      // Step 12: place_order without confirmation -> rejected
      const noConfRes = await client.callTool({ name: "place_order", arguments: {} });
      assert.equal(noConfRes.isError, true);

      // Step 13: place_order with valid confirmation_id
      const placeRes = await timed("place_order", () =>
        client.callTool({
          name: "place_order",
          arguments: { confirmation_id: confirmationId },
        }),
      );
      const order = (
        placeRes.structuredContent as {
          order: { order_id: string; status: string; total_rupees: number; placed_at: string };
        }
      ).order;
      assert.equal(order.status, "PLACED");

      // Step 14: replay confirmation -> rejected
      const replayRes = await timed("place_order_replay", () =>
        client.callTool({
          name: "place_order",
          arguments: { confirmation_id: confirmationId },
        }),
      );
      assert.equal(replayRes.isError, true);

      // Step 15-16: track_order + lifecycle progression
      const trackRes = await timed("track_order", () =>
        client.callTool({ name: "track_order", arguments: { order_id: order.order_id } }),
      );
      assert.equal(
        (trackRes.structuredContent as { order: { status: string } }).order.status,
        "PLACED",
      );

      // Verify persistent simulator advances on elapsed clock
      const profileRes = await client.callTool({ name: "get_user_profile", arguments: {} });
      assert.equal((profileRes.structuredContent as { ok: boolean }).ok, true);
      const dbOrder = await getPrisma().order.findUnique({ where: { id: order.order_id } });
      const progressed = await trackOrder(
        dbOrder!.userId,
        order.order_id,
        new Date(new Date(order.placed_at).getTime() + 4 * 60_000),
      );
      assert.equal(progressed.status, "PREPARING");

      // Step 17-18: separate order + cancel_order + verify stays CANCELLED
      await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: dish.id, quantity: 1 },
      });
      const prev2 = await client.callTool({ name: "preview_order", arguments: {} });
      const ord2 = await client.callTool({
        name: "place_order",
        arguments: {
          confirmation_id: (prev2.structuredContent as { confirmation_id: string }).confirmation_id,
        },
      });
      const orderId2 = (ord2.structuredContent as { order: { order_id: string } }).order.order_id;

      const cancelRes = await timed("cancel_order", () =>
        client.callTool({
          name: "cancel_order",
          arguments: { order_id: orderId2, reason: "MCP smoke test cancellation" },
        }),
      );
      assert.equal((cancelRes.structuredContent as { status: string }).status, "CANCELLED");

      const afterCancel = await trackOrder(
        dbOrder!.userId,
        orderId2,
        new Date(Date.now() + 90 * 60_000),
      );
      assert.equal(afterCancel.status, "CANCELLED");

      // Clean up test user records
      await getPrisma().$transaction([
        getPrisma().order.deleteMany({ where: { userId: dbOrder!.userId } }),
        getPrisma().user.delete({ where: { id: dbOrder!.userId } }),
      ]);

      console.log(
        JSON.stringify(
          {
            mcpSmokeOk: true,
            toolsDiscovered: listed.tools.length,
            restaurantId,
            dish: { id: dish.id, name: dish.name, priceRupees: dish.price_rupees },
            order1: {
              orderId: order.order_id,
              totalRupees: order.total_rupees,
              progressedTo: progressed.status,
            },
            order2: { orderId: orderId2, statusAfter90m: afterCancel.status },
            timingsMs: timings,
          },
          null,
          2,
        ),
      );
    } finally {
      await client.close();
      await transport.close();
    }
  } finally {
    const activeServer = server;
    if (activeServer) {
      await new Promise<void>((resolve) => activeServer.close(() => resolve()));
    }
    await disconnectPrisma();
  }
}

runPhase2McpSmoke().catch((err) => {
  console.error("Phase 2 MCP smoke test failed:", err);
  process.exitCode = 1;
});
