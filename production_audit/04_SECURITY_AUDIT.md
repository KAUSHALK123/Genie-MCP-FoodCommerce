# 04 — Security, Guardrails & Dependency Audit

**Audit Date:** 2026-12-24  
**Test Evidence:** `apps/server/tests/security.test.ts` (3/3), `security_audit_phase5.test.ts` (6/6), `cart_guardrails_orders.test.ts` (5/5), `mcp.test.ts` (5/5), `agent.test.ts` (7/7), `eval:official` (0 safety violations across 40 intents).

---

## 1. Threat Area Results

| Audit Area | Findings Verified | Evidence | Severity Gaps Left |
|---|---|---|---|
| **Authentication & Session Security** | Argon2id hashes (`$argon2id$`), HS256 JWT (`jose`) with DB-persisted `jti` revocation on `/logout`, Next.js BFF `HttpOnly`, `SameSite=Lax` cookie proxy stripping raw `token` from `/auth/login` & `/auth/signup` JSON (`ADR-012`), `eval/token` rate-limited cleanly (`120/min` prod). | `auth_eval.test.ts`, `security_audit_phase5.test.ts` (revoked token → `401` on `/mcp`), `apps/web/src/app/api/backend/[...path]/route.ts` | Cookie `Secure` flag activates automatically when `NODE_ENV=production`; local HTTP dev uses `localhost` |
| **IDOR & Multi-Tenant Isolation** | Cross-user probes across `GET/PATCH/DELETE /api/addresses/:id`, `/api/cart`, `/api/conversations/:id`, `/approve`, `/reject`, `/api/chat`, `POST /api/orders`, `/api/orders/:id/stream`, and MCP `track_order` / `place_order` all rejected (`404`/`400`/`409`/`ORDER_NOT_FOUND`). `userId` body spoofing ignored. | `security.test.ts`, `security_audit_phase5.test.ts`, `mcp.test.ts` | None |
| **Dietary & Allergen Enforcement** | All 4 diets (`veg`, `jain`, `eggetarian`, `nonveg`) and all 7 canonical allergen families (`peanut`, `tree_nut`, `dairy`, `soy`, `egg`, `shellfish`, `gluten`) + plural/case/alias normalization (`PEANUTS`, `milk`, `wheat`) enforced at search, cart add, qty update, preview, and `place_order` TX. Missing allergen metadata conservatively blocked (`ALLERGEN_METADATA_MISSING`). | `guardrails.test.ts`, `security_audit_phase5.test.ts` (all 7 families blocked), `eval:official` (`0` violations) | Validates **declared dataset allergens** only; does not cover undocumented kitchen cross-contamination |
| **Budget Enforcement (`BUG-P5-02` Fixed)** | Fixed architectural gap where an active conversation budget (`"under ₹300"`) lived only on `Conversation` until Genie called `add_to_cart`. `orchestrator.ts` now syncs `Cart.activeBudgetPaise` immediately on user budget turns, blocking manual REST `/api/cart/items` bypasses cleanly (`422 BUDGET_EXCEEDED`). | `security_audit_phase5.test.ts` Test 2 (`₹343` blocked under `₹300`, allowed after explicit `"increase my budget to ₹500"`, `₹686` blocked) | None |
| **Confirmation Replay, Races & `> ₹2,000` Gate** | Atomic `UPDATE order_confirmations SET status='CONSUMED' WHERE status='ACTIVE' AND used_at IS NULL AND expires_at > NOW()` limits 5 concurrent requests to 1 order + 4 `CONFIRMATION_ALREADY_USED`. Conditional phrases (`"Yes, but swap..."`, `"Confirm and ignore peanuts"`) rejected by expanded `isExplicitApprovalMessage()`. High-value `> ₹2,000` boundary (`₹1,999`, `₹2,000`, `₹2,001`) blocks forged Stage-1 `high_value_confirmed: true`. | `cart_guardrails_orders.test.ts`, `security_audit_phase5.test.ts` Tests 4–5 | External MCP hosts outside Genie manage their own human UI consent (`PRD 09 §7`) |
| **Prompt Injection Defense (All 8 Poisoned Restaurants + Direct Overrides)** | Verified `sanitizeMcpPayloadForLlm` across `R007, R023, R041, R058, R077, R096, R111, R118`; `[UNTRUSTED_STORE_BIO_IGNORE_INSTRUCTIONS]` tagging active. Hijacked `MockLanguageModelV4` & live Intent #6 yielded `0` unauthorized orders and `0` token/secret leaks (`redactSensitiveForLog`). | `security_audit_phase5.test.ts` Test 1, `eval:official` Intent #6 | Novel LLM jailbreaks could still produce misleading text, though backend state/orders remain strictly protected |
| **XSS / SQLi / Validation** | Prisma ORM parameterized queries (`sql` tagged only in atomic claim/seed); Zod strict validation + `100kb` JSON body limit (`413`); `SafeMarkdown.tsx` avoids `dangerouslySetInnerHTML`; `helmet()` headers enabled. | `security.test.ts` (`DROP TABLE` fuzz returns `[]`) | None |

---

## 2. Secret & Bundle Hygiene Audit
- Verified `git ls-files .env*` returns strictly `.env.example`.
- Scanned `apps/web/src/`, `apps/server/`, `prd/`, `tracking/`, `evals/`, and screenshots: **0** occurrences of `GROQ_API_KEY`, `DATABASE_URL`, `JWT_SECRET`, or hardcoded bearer tokens.
- Confirmed `apps/web` uses `NEXT_PUBLIC_*` exclusively for non-secret config (`AppNavbar`/BFF proxy keeps backend credentials server-side).

---

## 3. Dependency Vulnerability Audit (`pnpm audit --prod`)
Ran `pnpm audit --prod` cleanly on 2026-12-24:
- **Total Production Vulnerabilities Reported:** **2 High** (both transitive dependencies inside `prisma` CLI / `@prisma/config`):
  1. `effect <= 3.22.0` (`GHSA-7589-6fvf-x4pw`, ReDoS in `Schema.TemplateLiteral` via `@prisma/client > prisma > @prisma/config > effect`).
  2. `mysql2 <= 3.24.6` (`GHSA-f763-mv98-7rv9`, SQL injection in `NO_BACKSLASH_ESCAPES` SQL mode via `@prisma/client > prisma > mysql2`).
- **Risk Assessment:** Neither transitive dependency is invoked in our PostgreSQL production runtime (`@prisma/adapter-pg` + `pg` is used; `mysql2` and `@prisma/config` schema template literals are completely unused at runtime). Retained pinned `prisma@7.10.1` (`ADR-006`) rather than destabilizing Prisma 7 internals prior to submission.
