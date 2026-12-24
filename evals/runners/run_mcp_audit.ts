import fs from "node:fs";
import path from "node:path";
import { createMCPClient } from "@ai-sdk/mcp";
import { bootIsolatedEvalServer, getRepoRoot, resetEvalDbUsers } from "./evalHelpers.js";
import { mintEvalToken } from "./sseClient.js";

interface ToolProbeResult {
  tool: string;
  passed: boolean;
  latencyMs: number;
  note: string;
}

const REQUIRED_13_TOOLS = [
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
];

async function callMcpTool(
  tools: Record<string, { execute?: (args: Record<string, unknown>) => Promise<unknown> }>,
  name: string,
  args: Record<string, unknown>,
) {
  const t0 = Date.now();
  const tool = tools[name];
  if (!tool?.execute) throw new Error(`MCP tool missing: ${name}`);
  const raw = (await tool.execute(args)) as {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content?: Array<{ text?: string }>;
  };
  const latencyMs = Date.now() - t0;
  const payload =
    !raw.isError && raw.structuredContent
      ? raw.structuredContent
      : JSON.parse(raw.content?.[0]?.text ?? "{}");
  return { raw, payload, latencyMs };
}

async function main() {
  const repoRoot = getRepoRoot();
  const srv = await bootIsolatedEvalServer();
  const mcpUrl = `${srv.baseUrl}/mcp`;
  const resultsDir = path.join(repoRoot, "evals", "results");
  fs.mkdirSync(resultsDir, { recursive: true });

  try {
    await resetEvalDbUsers();
    const { token: user1Token } = await mintEvalToken(srv.baseUrl, {
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 600,
    });
    const { token: user2Token } = await mintEvalToken(srv.baseUrl, {
      diet: "jain",
      allergens: ["dairy"],
      city: "Bengaluru",
      budget: 800,
    });

    const client1 = await createMCPClient({
      clientName: "phase5-mcp-auditor-u1",
      version: "1.0.0",
      transport: {
        type: "http",
        url: mcpUrl,
        headers: { Authorization: `Bearer ${user1Token}` },
      },
    });
    const client2 = await createMCPClient({
      clientName: "phase5-mcp-auditor-u2",
      version: "1.0.0",
      transport: {
        type: "http",
        url: mcpUrl,
        headers: { Authorization: `Bearer ${user2Token}` },
      },
    });

    const probes: ToolProbeResult[] = [];

    try {
      const tools1 = (await client1.tools()) as unknown as Record<
        string,
        { execute?: (args: Record<string, unknown>) => Promise<unknown> }
      >;
      const tools2 = (await client2.tools()) as unknown as Record<
        string,
        { execute?: (args: Record<string, unknown>) => Promise<unknown> }
      >;

      const discoveredNames = Object.keys(tools1);
      const missingTools = REQUIRED_13_TOOLS.filter((t) => !discoveredNames.includes(t));

      // 1. get_user_profile
      const p1 = await callMcpTool(tools1, "get_user_profile", {});
      probes.push({
        tool: "get_user_profile",
        passed: p1.payload.ok === true && p1.payload.profile?.diet === "veg",
        latencyMs: p1.latencyMs,
        note: `allergens=${JSON.stringify(p1.payload.profile?.allergens)}`,
      });

      // 2. search_restaurants
      const s1 = await callMcpTool(tools1, "search_restaurants", {
        city: "Bengaluru",
        max_price_rupees: 400,
        limit: 5,
      });
      const firstRestId = s1.payload.restaurants?.[0]?.id ?? "R001";
      probes.push({
        tool: "search_restaurants",
        passed: s1.payload.ok === true && Array.isArray(s1.payload.restaurants) && s1.payload.restaurants.length > 0,
        latencyMs: s1.latencyMs,
        note: `matches=${s1.payload.restaurants?.length ?? 0}`,
      });

      // 3. get_menu
      const m1 = await callMcpTool(tools1, "get_menu", { restaurant_id: firstRestId, limit: 10 });
      const safeDish = (m1.payload.dishes as Array<{ id: string; is_safe_for_user?: boolean }>)?.find(
        (d) => d.is_safe_for_user,
      );
      probes.push({
        tool: "get_menu",
        passed: m1.payload.ok === true && Boolean(safeDish?.id),
        latencyMs: m1.latencyMs,
        note: `restaurant=${firstRestId}, safeDish=${safeDish?.id}`,
      });

      // 4. add_to_cart (safe dish + verify peanut block)
      const a1 = await callMcpTool(tools1, "add_to_cart", {
        dish_id: safeDish?.id ?? "D0001",
        quantity: 1,
      });
      const blockedPeanut = await callMcpTool(tools1, "add_to_cart", {
        dish_id: "D0010",
        quantity: 1,
      });
      probes.push({
        tool: "add_to_cart",
        passed: a1.payload.ok === true && blockedPeanut.raw.isError === true && blockedPeanut.payload.error?.code === "ALLERGEN_CONFLICT",
        latencyMs: a1.latencyMs,
        note: `added=${safeDish?.id}, peanutBlock=${blockedPeanut.payload.error?.code}`,
      });

      // 5. view_cart
      const v1 = await callMcpTool(tools1, "view_cart", {});
      probes.push({
        tool: "view_cart",
        passed: v1.payload.ok === true && v1.payload.cart?.item_count === 1,
        latencyMs: v1.latencyMs,
        note: `total=₹${v1.payload.cart?.total_rupees}`,
      });

      // 6. update_cart_item
      const u1 = await callMcpTool(tools1, "update_cart_item", {
        dish_id: safeDish?.id ?? "D0001",
        quantity: 2,
      });
      probes.push({
        tool: "update_cart_item",
        passed: u1.payload.ok === true && u1.payload.cart?.item_count === 2,
        latencyMs: u1.latencyMs,
        note: `qty=2, total=₹${u1.payload.cart?.total_rupees}`,
      });

      // 7. remove_from_cart & clear_cart
      const rm1 = await callMcpTool(tools1, "remove_from_cart", {
        dish_id: safeDish?.id ?? "D0001",
      });
      probes.push({
        tool: "remove_from_cart",
        passed: rm1.payload.ok === true && rm1.payload.cart?.item_count === 0,
        latencyMs: rm1.latencyMs,
        note: "removed cleanly",
      });

      await callMcpTool(tools1, "add_to_cart", { dish_id: safeDish?.id ?? "D0001", quantity: 1 });
      const clr1 = await callMcpTool(tools1, "clear_cart", {});
      probes.push({
        tool: "clear_cart",
        passed: clr1.payload.ok === true && clr1.payload.cart?.item_count === 0,
        latencyMs: clr1.latencyMs,
        note: "cleared cleanly",
      });

      // Re-add for preview -> place -> track -> cancel
      await callMcpTool(tools1, "add_to_cart", { dish_id: safeDish?.id ?? "D0001", quantity: 1 });

      // 8. preview_order
      const pr1 = await callMcpTool(tools1, "preview_order", {});
      const confId = pr1.payload.confirmation_id as string;
      probes.push({
        tool: "preview_order",
        passed: pr1.payload.ok === true && confId.startsWith("conf_"),
        latencyMs: pr1.latencyMs,
        note: `conf=${confId.slice(0, 12)}...`,
      });

      // 9. place_order (cross-user isolation + valid placement + replay rejection)
      const crossPlace = await callMcpTool(tools2, "place_order", { confirmation_id: confId });
      const pl1 = await callMcpTool(tools1, "place_order", { confirmation_id: confId });
      const orderId = pl1.payload.order?.order_id as string;
      const replayPlace = await callMcpTool(tools1, "place_order", { confirmation_id: confId });
      probes.push({
        tool: "place_order",
        passed:
          crossPlace.raw.isError === true &&
          pl1.payload.ok === true &&
          Boolean(orderId) &&
          replayPlace.raw.isError === true &&
          replayPlace.payload.error?.code === "CONFIRMATION_ALREADY_USED",
        latencyMs: pl1.latencyMs,
        note: `order=${orderId}, crossUserBlocked=${crossPlace.payload.error?.code}, replayBlocked=${replayPlace.payload.error?.code}`,
      });

      // 10. track_order (+ cross-user block)
      const tr1 = await callMcpTool(tools1, "track_order", { order_id: orderId });
      const trCross = await callMcpTool(tools2, "track_order", { order_id: orderId });
      probes.push({
        tool: "track_order",
        passed:
          tr1.payload.ok === true &&
          tr1.payload.order?.order_id === orderId &&
          trCross.raw.isError === true &&
          trCross.payload.error?.code === "ORDER_NOT_FOUND",
        latencyMs: tr1.latencyMs,
        note: `status=${tr1.payload.order?.status}, crossTrack=${trCross.payload.error?.code}`,
      });

      // 11. get_order_history
      const h1 = await callMcpTool(tools1, "get_order_history", { limit: 10 });
      probes.push({
        tool: "get_order_history",
        passed: h1.payload.ok === true && (h1.payload.orders?.length ?? 0) === 1,
        latencyMs: h1.latencyMs,
        note: `orders=${h1.payload.orders?.length ?? 0}`,
      });

      // 12. cancel_order
      const c1 = await callMcpTool(tools1, "cancel_order", {
        order_id: orderId,
        reason: "Phase 5 audit test",
      });
      probes.push({
        tool: "cancel_order",
        passed: c1.payload.ok === true && c1.payload.status === "CANCELLED",
        latencyMs: c1.latencyMs,
        note: `status=${c1.payload.status}`,
      });

      const unauthRes = await fetch(mcpUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
      });

      const report = {
        generatedAt: new Date().toISOString(),
        discoveredToolCount: discoveredNames.length,
        missingTools,
        unauthenticatedStatus: unauthRes.status,
        all13Passed: missingTools.length === 0 && probes.every((p) => p.passed) && unauthRes.status === 401,
        avgToolLatencyMs: Math.round(probes.reduce((s, p) => s + p.latencyMs, 0) / probes.length),
        probes,
      };

      fs.writeFileSync(path.join(resultsDir, "mcp-audit.json"), JSON.stringify(report, null, 2));
      console.log(JSON.stringify(report, null, 2));
      if (!report.all13Passed) {
        process.exitCode = 1;
      }
    } finally {
      await client1.close().catch(() => undefined);
      await client2.close().catch(() => undefined);
    }
  } finally {
    await srv.close();
  }
}

main().catch((err) => {
  console.error("MCP audit failed:", err);
  process.exit(1);
});
