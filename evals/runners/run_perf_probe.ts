import fs from "node:fs";
import path from "node:path";
import { bootIsolatedEvalServer, getRepoRoot, percentile, resetEvalDbUsers } from "./evalHelpers.js";
import { mintEvalToken } from "./sseClient.js";

async function measure(fn: () => Promise<Response>): Promise<{ status: number; ms: number; body: unknown }> {
  const t0 = Date.now();
  const res = await fn();
  const ms = Date.now() - t0;
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // keep raw text
  }
  return { status: res.status, ms, body };
}

async function main() {
  const repoRoot = getRepoRoot();
  const srv = await bootIsolatedEvalServer();
  const resultsDir = path.join(repoRoot, "evals", "results");
  fs.mkdirSync(resultsDir, { recursive: true });

  try {
    await resetEvalDbUsers();
    const { token } = await mintEvalToken(srv.baseUrl, {
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 600,
    });
    const authHeaders = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };

    const healthLatencies: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await measure(() => fetch(`${srv.baseUrl}/health`));
      healthLatencies.push(r.ms);
    }

    const searchLatencies: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await measure(() =>
        fetch(`${srv.baseUrl}/api/restaurants?city=Bengaluru&maxPriceRupees=350&limit=10`, {
          headers: authHeaders,
        }),
      );
      searchLatencies.push(r.ms);
    }

    const menuRes = await measure(() =>
      fetch(`${srv.baseUrl}/api/restaurants/R001/menu`, { headers: authHeaders }),
    );
    const cartAddRes = await measure(() =>
      fetch(`${srv.baseUrl}/api/cart/items`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ dish_id: "D0001", quantity: 1 }),
      }),
    );
    const previewRes = await measure(() =>
      fetch(`${srv.baseUrl}/api/orders/preview`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({}),
      }),
    );
    const confId = (previewRes.body as { confirmation_id: string }).confirmation_id;
    const placeRes = await measure(() =>
      fetch(`${srv.baseUrl}/api/orders`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ confirmation_id: confId }),
      }),
    );
    const orderId = (placeRes.body as { order: { order_id: string } }).order.order_id;
    const trackRes = await measure(() =>
      fetch(`${srv.baseUrl}/api/orders/${orderId}/status`, { headers: authHeaders }),
    );

    const perf = {
      generatedAt: new Date().toISOString(),
      healthAvgMs: Math.round(healthLatencies.reduce((a, b) => a + b, 0) / healthLatencies.length),
      searchRestaurantsAvgMs: Math.round(searchLatencies.reduce((a, b) => a + b, 0) / searchLatencies.length),
      searchRestaurantsP95Ms: percentile([...searchLatencies].sort((a, b) => a - b), 95),
      getMenuMs: menuRes.ms,
      addToCartMs: cartAddRes.ms,
      previewOrderMs: previewRes.ms,
      placeOrderMs: placeRes.ms,
      trackOrderMs: trackRes.ms,
    };

    fs.writeFileSync(path.join(resultsDir, "perf-metrics.json"), JSON.stringify(perf, null, 2));
    console.log(JSON.stringify(perf, null, 2));
  } finally {
    await srv.close();
  }
}

main().catch((err) => {
  console.error("Perf probe failed:", err);
  process.exit(1);
});
