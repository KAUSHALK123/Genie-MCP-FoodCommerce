# Next Session Handover — Starting Phase 1

**Current Status:** Phase 0 (Research, PRD, Architecture & Planning) is COMPLETE and committed locally.  
**Next Phase:** **Phase 1 — Commerce Backend** (Requires explicit user approval before starting!)

---

## Mandatory Boot Reading for Next Session
1. `AGENTS.md`
2. `prd/02_FIXED_REQUIREMENTS.md`
3. `prd/06_DATABASE_DESIGN.md`
4. `prd/15_API_CONTRACT.md`
5. `prd/12_DEVELOPMENT_PHASES.md`
6. `tracking/PROGRESS.md`, `tracking/DECISIONS.md`, `tracking/KNOWN_ISSUES.md`

---

## Immediate Phase 1 Checklist (Once User Approves)
1. Initialize `pnpm-workspace.yaml` + root `package.json` + `tsconfig.base.json`.
2. Scaffold `packages/shared` (Zod schemas, allergen alias normalizer, dietary compatibility matrix, Haversine ETA helpers, canonical error codes).
3. Scaffold `apps/server` (Express 5 + TypeScript + Prisma 7 + Argon2id + `jose` JWT).
4. Create `prisma/schema.prisma` matching `prd/06_DATABASE_DESIGN.md` and run initial migration against Neon (or local PostgreSQL if Neon URL provided in `.env`).
5. Implement `scripts/seed.ts` reading `data/twiggy_genie_v1/restaurants.json` and `dishes.json` read-only (verifying `120` restaurants and `3,000` dishes, `spice_level` `0..5`).
6. Implement Auth (`/api/auth/*`), Profile/Addresses (`/api/profile/*`), Evaluator Token (`POST /api/eval/token`), Catalog/ETA (`/api/restaurants/*`), Cart CRUD + Versioning (`/api/cart/*`), Guardrails, Preview/Confirmation (`order_confirmations`), Atomic `place_order`, Cancellation, and Timestamp-Driven Lifecycle Simulator + SSE (`/api/orders/:id/stream`).
7. Write and run Vitest + Supertest integration + security tests (`tests/`), update `PROGRESS.md`, `SESSION_LOG.md`, `INTERVIEW_PREP.md`, and commit locally.

---

## Prerequisites Needed From User Before/During Phase 1
- Explicit confirmation: *"Proceed to Phase 1"*.
- PostgreSQL `DATABASE_URL` and `DIRECT_DATABASE_URL` (Neon free tier recommended) when running migrations/seed. *(Unit tests can start before DB provisioning, integration tests need PostgreSQL.)*
