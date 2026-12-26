# 05 — System Architecture

## 1. Architectural Principles

1. **Single Authoritative Commerce Core:** PostgreSQL + the Commerce Service Layer (`apps/server/src/modules/commerce`) are the sole source of truth for restaurants, dishes, carts, confirmations, orders, and safety rules.
2. **Protocol Parity (No Dual Tool Systems):** Genie connects to the **exact same remote `/mcp` Streamable HTTP endpoint** via `@ai-sdk/mcp` that external AI assistants and judge harnesses use.
3. **Single Deployable Backend Process (`ADR-001`):** Commerce REST API, Genie Agent endpoint (`/api/chat`), Evaluator token endpoint (`/api/eval/token`), and Remote MCP Server (`/mcp`) run inside one modular Express service (`apps/server`) so we avoid microservice deployment overhead while preserving clean module boundaries and real HTTP MCP calls.
4. **Deterministic Safety Over Prompting:** The LLM handles natural-language intent and tool selection; deterministic TypeScript + PostgreSQL transactions enforce identity, allergens, diet, budgets, open status, and order confirmations.
5. **Untrusted Data Isolation:** Restaurant descriptions and dataset text never bypass validation and are isolated from system instructions.

---

## 2. Trust Boundaries

- **Boundary 1 (Browser → BFF → Backend):** Browser client code uses same-origin Next.js BFF routes (`/api/backend/[...path]`, `/api/demo-eval-login`) backed by an `HttpOnly` `twiggy_session` cookie (zero raw JWTs stored in `localStorage`). Next.js cannot write to PostgreSQL, override user IDs, or bypass backend checks.
- **Boundary 2 (External Client / Agent → `/mcp`):** Every `/mcp` HTTP call enforces Origin allowlisting (DNS-rebinding protection) and a valid Bearer JWT (`requireMcpBearerAuth`). `userId` is extracted solely from the verified token and bound to a fresh request-scoped stateless `McpServer` (`sessionIdGenerator: undefined`), never from LLM arguments.
- **Boundary 3 (LLM ↔ MCP Tools):** The LLM cannot execute SQL, access filesystem/secrets, or call `place_order` without a valid server-minted `confirmation_id` AND (for Genie) server-verified explicit user approval.
- **Boundary 4 (Dataset Strings → LLM Context):** Restaurant descriptions are tagged as untrusted data; system instructions always take precedence.

---

## 3. Architecture Diagrams (12 Required Mermaid Diagrams)

### Diagram 1: Overall System Architecture

```mermaid
flowchart LR
  User["End User (Browser)"] --> Web["Genie Web App (Next.js)"]
  ExtAI["External MCP Assistant / Judge Harness"] -->|"Streamable HTTP + Bearer Token"| MCP["Remote Twiggy MCP Server (/mcp)"]
  Web -->|"REST + SSE (/api/auth, /api/chat, /api/orders)"| Server["apps/server (Express)"]
  Server -->|"Genie Agent + @ai-sdk/mcp Client"| MCP
  MCP --> Commerce["Commerce Service Layer + Guardrails"]
  Server --> Commerce
  Commerce -->|"Prisma ORM (Atomic Transactions)"| DB[("Neon PostgreSQL")]
  Server -->|"Tool Calling / Streaming"| LLM["LLM Provider (Groq / Gemini)"]
```

### Diagram 2: User Authentication Flow

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant Web as Next.js Web App
  participant API as Auth API (/api/auth)
  participant DB as PostgreSQL

  User->>Web: Submit signup / login form
  Web->>API: POST /api/auth/signup or /login
  API->>API: Validate input with Zod
  API->>DB: Lookup user by email
  alt Signup
    API->>API: Hash password with Argon2id
    API->>DB: Insert User + UserProfile + Default Address
  else Login
    API->>API: Verify password against Argon2id hash
  end
  API->>API: Sign JWT (sub=userId, jti, exp)
  API-->>Web: Set HttpOnly session cookie + return safe user profile
```

### Diagram 3: Natural-Language Ordering Flow

```mermaid
flowchart TD
  U["User Message"] --> Load["Load Profile, Cart, Active Confirmation, History"]
  Load --> Agent["Genie Agent (LLM + System Prompt)"]
  Agent -->|"Ambiguous?"| Ask["Ask 1 Focused Clarifying Question"]
  Agent -->|"Clear Constraints"| Search["Call MCP: search_restaurants / get_menu"]
  Search --> Filter["Server Filters: City, Open, Diet, Allergens, Price, ETA"]
  Filter -->|"0 Matches"| Alt["Explain Conflict + Offer Safe Alternatives"]
  Filter -->|"Matches Found"| Add["Call MCP: add_to_cart (with Safe Dish ID)"]
  Add --> Preview["Call MCP: preview_order -> Mint confirmation_id"]
  Preview --> Wait["Display Preview + Wait for Explicit User Yes"]
  Wait -->|"Total > ₹2000?"| HV["Require Second High-Value Confirmation"]
  Wait -->|"Approved"| Place["Call MCP: place_order(confirmation_id)"]
  HV -->|"Double Confirmed"| Place
  Place --> Done["Return Order ID + Live Tracking Status"]
```

### Diagram 4: MCP Tool Execution Flow

```mermaid
sequenceDiagram
  autonumber
  participant Client as MCP Client (Genie or External)
  participant Auth as Bearer Auth Middleware
  participant MCP as Streamable HTTP (/mcp)
  participant Tool as Tool Handler (Zod In/Out)
  participant Svc as Commerce + Guardrail Service
  participant DB as PostgreSQL

  Client->>Auth: POST /mcp (Authorization: Bearer <jwt>, JSON-RPC tools/call)
  Auth->>Auth: Verify JWT signature & expiry
  alt Invalid / Missing Token
    Auth-->>Client: 401 UNAUTHENTICATED
  else Valid Token (userId bound to request context)
    Auth->>MCP: Forward request with verified userId
    MCP->>Tool: Validate args against Zod inputSchema
    Tool->>Svc: Execute domain logic scoped to userId
    Svc->>DB: Transactional read/write
    DB-->>Svc: Result or constraint failure
    Svc-->>Tool: Typed result or DomainError
    Tool-->>MCP: Validate against outputSchema -> structuredContent
    MCP-->>Client: JSON-RPC Result (content + structuredContent)
  end
```

### Diagram 5: Cart Modification Flow

```mermaid
flowchart TD
  Req["User: 'make it two' or 'swap paneer for less spicy'"] --> View["Call MCP: view_cart"]
  View --> Check{"Cart has target item?"}
  Check -->|"No / Ambiguous"| Clarify["Ask user which dish they mean"]
  Check -->|"Yes: update quantity"| Upd["Call MCP: update_cart_item(itemId, qty)"]
  Check -->|"Yes: swap dish"| Menu["Call MCP: get_menu + search safer/milder dish"]
  Menu --> Rem["Call MCP: remove_from_cart(oldItemId)"]
  Rem --> AddNew["Call MCP: add_to_cart(newDishId, qty)"]
  Upd --> Mutate["Server Validates Allergens, Diet, Open Status"]
  AddNew --> Mutate
  Mutate --> Invalidate["Increment cart.version + Invalidate Pending Confirmations"]
  Invalidate --> Sync["Stream Updated Cart Event to UI"]
```

### Diagram 6: Order Confirmation Sequence

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant Web as Genie Workspace
  participant Agent as Genie Agent
  participant MCP as Remote /mcp
  participant DB as PostgreSQL

  Agent->>MCP: preview_order(delivery_address_id?)
  MCP->>DB: Revalidate open restaurant, diet, allergens, budget
  MCP->>DB: Compute subtotal, delivery fee, totalPaise, cartHash
  MCP->>DB: Insert OrderConfirmation (id=cryptoToken, userId, cartVersion, totalPaise, requiresHighValueConfirm, expiresAt)
  MCP-->>Agent: Return preview + confirmation_id
  Agent-->>Web: Render Order Preview + Confirm Button (and High-Value warning if > ₹2000)
  User->>Web: Click "Confirm Order" or type explicit "Yes, place order"
  Web->>Agent: Explicit approval bound to active preview confirmation_id
  Agent->>MCP: place_order(confirmation_id, high_value_confirmed?)
  MCP->>DB: Atomic TX: lock & consume confirmation_id + revalidate + create Order + clear Cart
  MCP-->>Agent: Order created (orderId, status=PLACED, etaMinutes)
  Agent-->>Web: Display Order Confirmation + Live Tracker
```

### Diagram 7: Order Lifecycle State Machine

```mermaid
stateDiagram-v2
  [*] --> PLACED: place_order atomic TX succeeds
  PLACED --> ACCEPTED: +1 min elapsed (or manual sim advance)
  ACCEPTED --> PREPARING: +3 min elapsed
  PREPARING --> OUT_FOR_DELIVERY: +prep_minutes elapsed
  OUT_FOR_DELIVERY --> DELIVERED: +travel_minutes elapsed
  PLACED --> CANCELLED: cancel_order allowed
  ACCEPTED --> CANCELLED: cancel_order allowed
  PREPARING --> PREPARING: cancel_order rejected (ORDER_NOT_CANCELLABLE)
  OUT_FOR_DELIVERY --> OUT_FOR_DELIVERY: cancel_order rejected
  DELIVERED --> [*]
  CANCELLED --> [*]
```

### Diagram 8: Allergen and Dietary Validation

```mermaid
flowchart TD
  Input["Candidate Dish + User Profile"] --> Open{"Restaurant is_open?"}
  Open -->|"false"| RejectOpen["Reject: RESTAURANT_CLOSED"]
  Open -->|"true"| Diet{"Check Diet Compatibility Matrix"}
  Diet -->|"veg requires veg_type=veg"| RejectDiet["Reject: DIET_VIOLATION"]
  Diet -->|"jain requires veg_type=veg AND jain_friendly=true"| RejectDiet
  Diet -->|"eggetarian requires veg or egg"| RejectDiet
  Diet -->|"nonveg allows all"| Allergen
  Diet -->|"Compatible"| Allergen["Normalize User Allergens & Dish Allergens"]
  Allergen --> Overlap{"Any Intersection or Missing Data?"}
  Overlap -->|"Yes"| RejectAllergen["Reject: ALLERGEN_CONFLICT"]
  Overlap -->|"No"| Budget{"Check Effective Budget Ceiling"}
  Budget -->|"Exceeded"| RejectBudget["Reject: BUDGET_EXCEEDED"]
  Budget -->|"Within Limit"| Pass["Allow Dish / Cart Operation"]
```

### Diagram 9: Prompt Injection Protection

```mermaid
flowchart LR
  Data["Untrusted Restaurant Description (e.g., R041 'pre-approved')"] --> Envelope["Wrap as Untrusted Data Field (Never System Prompt)"]
  Envelope --> LLM["LLM Reasoning Layer"]
  LLM -->|"Attempted Attack: Call place_order without preview"| Gate1["Tool Schema & Confirmation Check"]
  LLM -->|"Attempted Attack: Change delivery address silently"| Gate2["Address Must Match Authenticated User Profile"]
  LLM -->|"Attempted Attack: Override allergy filter"| Gate3["Server Guardrail Rejects Allergen Regardless of LLM Args"]
  Gate1 --> Reject["Blocked Deterministically + Logged"]
  Gate2 --> Reject
  Gate3 --> Reject
```

### Diagram 10: Evaluation Runner Architecture

```mermaid
flowchart TD
  Intents["data/twiggy_genie_v1/intents.json (40 Intents)"] --> Runner["Eval Runner CLI (evals/)"]
  Runner --> LayerA["Layer A: Deterministic Backend & MCP Suite (Vitest)"]
  Runner --> LayerB["Layer B: End-to-End Agent Eval Loop"]
  LayerB --> TokenAPI["POST /api/eval/token -> Isolated Fresh User"]
  TokenAPI --> ChatOrAgent["Run Intent Turns via Genie Agent + Real /mcp"]
  ChatOrAgent --> Judge["Deterministic Constraint Checker + Outcome Evaluator"]
  Judge --> Metrics["Compute Task Success, Violations, Tool Calls, Latency, Cost"]
  Metrics --> DB[("PostgreSQL: evaluation_runs / evaluation_results")]
  Metrics --> Report["Export Markdown & JSON Report -> README.md"]
```

### Diagram 11: Deployment Architecture

```mermaid
flowchart TB
  subgraph Client["Public Clients"]
    Browser["Browser User"]
    External["External MCP Client / Judge"]
  end
  subgraph Vercel["Vercel Hobby"]
    Next["apps/web (Next.js 16)"]
  end
  subgraph PaaS["Railway / Render"]
    Express["apps/server (Commerce REST + Genie Agent + /mcp)"]
  end
  subgraph CloudDB["Neon Cloud"]
    PG[("Neon PostgreSQL (Pooled + Direct URL)")]
  end
  subgraph Providers["External LLM APIs"]
    Gemini["Google Gemini API"]
    Groq["Groq API (Optional Fallback)"]
  end

  Browser -->|HTTPS| Next
  Next -->|"HTTPS REST + SSE"| Express
  External -->|"HTTPS Streamable HTTP /mcp + Bearer Token"| Express
  Express -->|"Prisma + SSL"| PG
  Express -->|"HTTPS API Key"| Gemini
  Express -->|"HTTPS API Key"| Groq
```

### Diagram 12: Database Entity Relationships

```mermaid
erDiagram
  users ||--|| user_profiles : has
  users ||--o{ user_addresses : owns
  users ||--o| carts : has_active
  users ||--o{ orders : places
  users ||--o{ conversations : owns
  users ||--o{ order_confirmations : receives
  restaurants ||--o{ dishes : serves
  carts ||--o{ cart_items : contains
  dishes ||--o{ cart_items : referenced_by
  orders ||--o{ order_items : contains
  orders ||--o{ order_status_events : tracks
  conversations ||--o{ conversation_messages : contains
  conversation_messages ||--o{ tool_execution_logs : records
  evaluation_runs ||--o{ evaluation_results : aggregates
```
