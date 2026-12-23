# Twiggy Genie

**Natural-Language Conversational Food Ordering Platform + Remote MCP Server**

> **Project Status:** Phase 1 (Commerce Backend, PostgreSQL/Neon Migrations, Dataset Seeding, Guardrails & Order Lifecycle) **COMPLETE**. Ready for Phase 2 (Remote MCP Server) upon approval.

---

## Overview

Twiggy Genie enables users to order food across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai**) from 120 restaurants and 3,000 dishes using natural-language conversations—both through the **Genie AI Web App** and through **external MCP-compatible AI assistants** connected to our remote `/mcp` Streamable HTTP server.

All safety rules—dietary restrictions (`veg`, `jain`, `eggetarian`, `nonveg`), normalized allergen blocking, budget limits, closed-restaurant checks, single-use order confirmation IDs, and prompt injection immunity—are enforced **deterministically in backend TypeScript and PostgreSQL transactions**, never relying on LLM compliance alone.

---

## Architecture at a Glance

```text
Genie Web App (Next.js) ──▶ Genie Agent (@ai-sdk/mcp) ──┐
                                                         ├──▶ Remote MCP Server (/mcp) ──▶ Commerce Service Layer ──▶ PostgreSQL (Neon)
External MCP Assistants / Judge Harness ─────────────────┘
```

For full architecture diagrams and trust boundaries, see [ARCHITECTURE.md](ARCHITECTURE.md) and [prd/05_SYSTEM_ARCHITECTURE.md](prd/05_SYSTEM_ARCHITECTURE.md).

---

## Repository Structure

```text
twiggy-genie/
├── prd/            # 18-part PRD, DB schema, MCP & REST contracts, guardrails, eval plan
├── research/       # Dataset audit, MCP SDK, agent framework, LLM providers, security & hosting research
├── tracking/       # Progress tracker, session log, ADRs, known issues, interview prep, handover
├── data/           # Untouched official dataset (twiggy_genie_v1)
├── apps/
│   ├── web/        # Next.js 16 frontend (Phase 4)
│   └── server/     # Express Commerce API + Remote /mcp + Genie Agent (Phases 1-3)
├── packages/
│   └── shared/     # Shared Zod schemas, allergen/diet guardrails, ETA math (Phase 1)
├── evals/          # Layer A/B evaluation runner & failure logs (Phase 5)
├── tests/          # Unit, integration, security & E2E tests (Phases 1-5)
├── scripts/        # Database seeding & utility scripts (Phase 1)
├── AGENTS.md       # Permanent coding agent rules
├── ARCHITECTURE.md # High-level architecture summary
└── .env.example    # Required environment variables (no secrets)
```

---

## Quick Start (Local Backend — Phase 1)

1. Copy `.env.example` to `.env` and fill your Neon `DATABASE_URL`, `DIRECT_DATABASE_URL`, `TEST_DATABASE_URL`, `TEST_DIRECT_DATABASE_URL`, and `JWT_SECRET`.
2. Install dependencies and build shared package:
   ```powershell
   pnpm install
   pnpm build
   ```
3. Generate Prisma client, apply migrations, and seed the dataset (`120` restaurants, `3,000` dishes):
   ```powershell
   pnpm db:generate
   pnpm db:migrate:deploy
   pnpm db:seed
   ```
4. Start the Commerce API server (`http://localhost:4000`):
   ```powershell
   pnpm dev:server
   ```
5. Run all unit, integration, security, and smoke tests (against isolated `TEST_DATABASE_URL`):
   ```powershell
   pnpm test
   pnpm smoke:phase1
   ```

---

## Automated Evaluator Contract (Verified — Phase 1)

Judges and automated evaluation harnesses obtain an isolated user bearer token via:

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Response:
```json
{
  "token": "<signed-jwt-bearer-token>"
}
```

Use the returned `token` as `Authorization: Bearer <token>` against the remote Streamable HTTP MCP endpoint at `/mcp`.

*(Deployment URLs and live smoke-test commands will be published here after Phase 7.)*

---

## Evaluation Results

*Evaluation results are not yet available because application implementation has not started (Phase 0).*  
Once Phase 5 completes, reproducible Layer A (deterministic safety) and Layer B (40-intent end-to-end agent) metrics will be published here honestly.

---

## Documentation Index

- **Requirements & Scope:** [prd/01_PROBLEM_STATEMENT.md](prd/01_PROBLEM_STATEMENT.md), [prd/02_FIXED_REQUIREMENTS.md](prd/02_FIXED_REQUIREMENTS.md), [prd/03_FEATURES.md](prd/03_FEATURES.md)
- **Specs:** [prd/06_DATABASE_DESIGN.md](prd/06_DATABASE_DESIGN.md), [prd/07_MCP_CONTRACT.md](prd/07_MCP_CONTRACT.md), [prd/15_API_CONTRACT.md](prd/15_API_CONTRACT.md)
- **Safety & Evals:** [prd/09_SECURITY_GUARDRAILS.md](prd/09_SECURITY_GUARDRAILS.md), [prd/10_EVALUATION_STRATEGY.md](prd/10_EVALUATION_STRATEGY.md)
- **Research:** [research/DATASET_RESEARCH.md](research/DATASET_RESEARCH.md), [research/MCP_RESEARCH.md](research/MCP_RESEARCH.md)
- **Roadmap & Learning Guide:** [prd/12_DEVELOPMENT_PHASES.md](prd/12_DEVELOPMENT_PHASES.md), [tracking/INTERVIEW_PREP.md](tracking/INTERVIEW_PREP.md)
