# 06 — Performance Report (Phase 5 Measurements)

**Measurement Date:** 2026-12-24  
**Database:** Cloud Neon PostgreSQL (`ap-southeast-1` Singapore TLS) from local Windows development host (`TEST_DATABASE_URL`).

---

## 1. Direct REST & DB Latency (`evals/results/perf-metrics.json`)

| Operation | Measured Latency | Notes |
|---|---:|---|
| `GET /health` (avg 5 runs) | **`2 ms`** | Express in-memory check |
| `GET /api/restaurants` (avg 5 runs) | **`377 ms`** | Includes Neon TLS roundtrip + Haversine ETA |
| `GET /api/restaurants` (P95) | **`443 ms`** | |
| `GET /api/restaurants/:id/menu` | **`353 ms`** | Annotated 25-dish safety evaluation |
| `POST /api/cart/items` | **`1,414 ms`** | Multi-query Prisma TX + validation |
| `POST /api/orders/preview` | **`646 ms`** | Cart hash + confirmation write |
| `POST /api/orders` | **`1,142 ms`** | Atomic confirmation claim + TX order snapshots |
| `GET /api/orders/:id/status` | **`280 ms`** | Lifecycle sync check |

## 2. Direct MCP Tool Latency (`evals/results/mcp-audit.json`)
- **13-Tool Average Execution Latency:** **`657 ms`** (range: `225 ms` on `get_order_history` to `1,430 ms` on `add_to_cart`).

## 3. Live Groq 40-Intent Agent Latency & Tokens (`evals/results/official-intents.json`)
- **Average Total Latency:** **`3,223 ms`**
- **Median Latency (P50):** **`3,294 ms`**
- **P95 Latency:** **`5,430 ms`** | **Max:** **`5,756 ms`**
- **Average Time to First Token (TTFT):** **`2,898 ms`**
- **Average Tool Calls / Intent:** **`0.95`**
- **Tokens:** `2,812` avg input, `120` avg output, `117,290` total tokens (`$0.062885` estimated total API cost).
