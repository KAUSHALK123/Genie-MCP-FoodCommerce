import { MockLanguageModelV4 } from "ai/test";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { getEnv, resetEnvCacheForTesting } from "../src/config/env.js";
import { disconnectPrisma, getPrisma } from "../src/database/prisma.js";
import { isExplicitApprovalMessage } from "../src/modules/agent/consent.js";
import { runChatTurn } from "../src/modules/agent/orchestrator.js";
import { extractBudgetFromMessagePaise } from "../src/modules/agent/prompt.js";
import { ensureTestDbReady, resetTestUserData } from "./helpers/testDb.js";

const app = createApp();

function makeScriptedToolModel(
  toolSteps: Array<Array<{ toolName: string; args: Record<string, unknown> }>>,
  replyText: string,
): MockLanguageModelV4 {
  let step = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const idx = step;
      step += 1;
      const calls = toolSteps[idx] ?? [];
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            if (calls.length > 0) {
              for (let i = 0; i < calls.length; i++) {
                controller.enqueue({
                  type: "tool-call",
                  toolCallId: `vh-${step}-${i}`,
                  toolName: calls[i]!.toolName,
                  input: JSON.stringify(calls[i]!.args),
                });
              }
              controller.enqueue({
                type: "finish",
                finishReason: { unified: "tool-calls", raw: "tool_calls" },
                usage: {
                  inputTokens: { total: 40, noCache: 40, cacheRead: 0, cacheWrite: 0 },
                  outputTokens: { total: 20, text: 20, reasoning: 0 },
                },
              });
            } else {
              controller.enqueue({ type: "text-start", id: "vh-t" });
              controller.enqueue({ type: "text-delta", id: "vh-t", delta: replyText });
              controller.enqueue({ type: "text-end", id: "vh-t" });
              controller.enqueue({
                type: "finish",
                finishReason: { unified: "stop", raw: "stop" },
                usage: {
                  inputTokens: { total: 35, noCache: 35, cacheRead: 0, cacheWrite: 0 },
                  outputTokens: { total: 20, text: 20, reasoning: 0 },
                },
              });
            }
            controller.close();
          },
        }),
      };
    },
  });
}

describe("Phase 6 Feature 1 (Voice) & Feature 2 (Hinglish & Multilingual Safety)", () => {
  beforeAll(async () => {
    await ensureTestDbReady();
  });

  beforeEach(async () => {
    await resetTestUserData();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("enforces auth, MIME whitelist, duration, and empty-speech handling on POST /api/voice/transcribe", async () => {
    const unauth = await request(app)
      .post("/api/voice/transcribe")
      .set("Content-Type", "audio/webm")
      .send(Buffer.alloc(512));
    expect(unauth.status).toBe(401);

    const tokenRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru" });
    const token = tokenRes.body.token as string;

    const badMime = await request(app)
      .post("/api/voice/transcribe")
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ fake: true }));
    expect(badMime.status).toBe(400);

    const tooSmall = await request(app)
      .post("/api/voice/transcribe")
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "audio/webm")
      .send(Buffer.from([1, 2, 3]));
    expect(tooSmall.status).toBe(400);

    const tooLong = await request(app)
      .post("/api/voice/transcribe")
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "audio/webm")
      .set("x-voice-duration-sec", "60")
      .send(Buffer.alloc(512, 1));
    expect(tooLong.status).toBe(400);

    // Mock global fetch temporarily only for external Groq Whisper endpoint
    const realFetch = globalThis.fetch;
    const prevKey = process.env.GROQ_API_KEY;
    process.env.GROQ_API_KEY = "gsk_test_dummy_key_for_unit_test_only";
    resetEnvCacheForTesting();
    getEnv();

    globalThis.fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            text: "Bhai 300 ke andar kuch spicy veg batao",
            language: "hi",
            duration: 3.4,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    ) as typeof fetch;

    try {
      const okRes = await request(app)
        .post("/api/voice/transcribe")
        .set("Authorization", `Bearer ${token}`)
        .set("Content-Type", "audio/webm")
        .set("x-voice-lang", "hi")
        .set("x-voice-duration-sec", "4")
        .send(Buffer.alloc(1024, 9));
      expect(okRes.status).toBe(200);
      expect(okRes.body.text).toBe("Bhai 300 ke andar kuch spicy veg batao");
      expect(okRes.body.language).toBe("hi");
      expect(JSON.stringify(okRes.body)).not.toContain("gsk_");
    } finally {
      globalThis.fetch = realFetch;
      if (prevKey === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = prevKey;
      resetEnvCacheForTesting();
    }
  });

  it("extracts Hinglish, Hindi Devanagari & English budgets accurately and rejects conditional approvals", () => {
    // Budget extraction (paise) across English, Hinglish, and Devanagari
    expect(extractBudgetFromMessagePaise("Bhai 300 ke andar kuch spicy veg batao")).toBe(30000);
    expect(extractBudgetFromMessagePaise("Budget 500 kar do please")).toBe(50000);
    expect(extractBudgetFromMessagePaise("350 se kam veg dinner")).toBe(35000);
    expect(extractBudgetFromMessagePaise("३०० के अंदर मसाला डोसा दिखाओ")).toBe(30000);
    expect(extractBudgetFromMessagePaise("500 rupaye tak biryani")).toBe(50000);
    expect(extractBudgetFromMessagePaise("Peanut nahi hona chahiye")).toBeNull();

    // Multilingual approval vs modification / conditional gates
    expect(isExplicitApprovalMessage("Haan order place kar do")).toBe(true);
    expect(isExplicitApprovalMessage("Haan, confirm kar do")).toBe(true);
    expect(isExplicitApprovalMessage("Haan, lekin paneer change karo")).toBe(false);
    expect(isExplicitApprovalMessage("Haan, par quantity change karo")).toBe(false);
    expect(isExplicitApprovalMessage("Haan, par D0010 bhi add karo")).toBe(false);
    expect(isExplicitApprovalMessage("Ruko abhi mat order karo")).toBe(false);
    expect(isExplicitApprovalMessage("Nahi cancel karo")).toBe(false);
    expect(isExplicitApprovalMessage("Teen kar do")).toBe(false);
  });

  it("enforces Hinglish budgets, peanut mat dalna, teen kar do, swaps, cancel & conditional non-approval across /mcp", async () => {
    const evalRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru" });
    const token = evalRes.body.token as string;
    const meRes = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    const userId = meRes.body.user.id as string;

    const prisma = getPrisma();
    const safeUnder250 = await prisma.dish.findFirst({
      where: {
        restaurant: { city: "Bengaluru", isOpen: true },
        vegType: "veg",
        NOT: { allergens: { hasSome: ["peanut", "peanuts"] } },
        pricePaise: { lte: 25000, gte: 15000 },
      },
      orderBy: { pricePaise: "asc" },
    });
    const peanutDish = await prisma.dish.findFirst({
      where: {
        restaurant: { city: "Bengaluru", isOpen: true },
        allergens: { hasSome: ["peanut", "peanuts"] },
      },
    });
    expect(safeUnder250).toBeTruthy();
    expect(peanutDish).toBeTruthy();

    // Scenario 1 & 2: "Bhai 300 ke andar kuch spicy veg batao" + "Peanut mat dalna"
    // Must sync ₹300 active budget onto Cart AND still block peanut dish
    const t1 = await runChatTurn({
      userId,
      bearerToken: token,
      message: "Bhai 300 ke andar kuch spicy veg batao, peanut mat dalna",
      modelOverride: makeScriptedToolModel(
        [
          [
            {
              toolName: "search_restaurants",
              args: { max_spice_level: 5, min_spice_level: 3, max_price_rupees: 300 },
            },
          ],
          [{ toolName: "add_to_cart", args: { dish_id: peanutDish!.id, quantity: 1 } }],
          [{ toolName: "add_to_cart", args: { dish_id: safeUnder250!.id, quantity: 1 } }],
        ],
        `Peanut dish blocked, safe veg dish ${safeUnder250!.id} add kar diya hai.`,
      ),
    });

    const peanutBlock = t1.toolTraces.find(
      (t) => t.toolName === "add_to_cart" && t.status === "error",
    );
    expect(peanutBlock?.errorCode).toBe("ALLERGEN_CONFLICT");

    // Scenario 3: "Teen kar do" -> 3 * (₹150..₹250) = ₹450..₹750 exceeds ₹300 budget -> blocked with BUDGET_EXCEEDED!
    const t2 = await runChatTurn({
      userId,
      bearerToken: token,
      conversationId: t1.conversationId,
      message: "Teen kar do",
      modelOverride: makeScriptedToolModel(
        [[{ toolName: "update_cart_item", args: { dish_id: safeUnder250!.id, quantity: 3 } }]],
        "₹300 budget ke andar 3 quantity nahi ho sakti.",
      ),
    });
    expect(t2.toolTraces[0]?.errorCode).toBe("BUDGET_EXCEEDED");

    // Scenario 4: "Budget 500 kar do" -> updates ceiling to ₹500 (allows 2 * <=₹250 = <=₹500), then preview
    const t3 = await runChatTurn({
      userId,
      bearerToken: token,
      conversationId: t1.conversationId,
      message: "Budget 500 kar do aur ek aur add karo",
      modelOverride: makeScriptedToolModel(
        [
          [{ toolName: "update_cart_item", args: { dish_id: safeUnder250!.id, quantity: 2 } }],
          [{ toolName: "preview_order", args: {} }],
        ],
        "Preview ready hai. Confirm karna chahenge?",
      ),
    });
    expect(t3.latestConfirmationToken).toMatch(/^conf_/);

    // Scenario 5: "Haan, lekin paneer change karo" -> MUST NOT approve or place order!
    const t4 = await runChatTurn({
      userId,
      bearerToken: token,
      conversationId: t1.conversationId,
      message: "Haan, lekin paneer change karo aur thoda kam spicy wala dikhao",
      modelOverride: makeScriptedToolModel(
        [
          [
            {
              toolName: "get_menu",
              args: { restaurant_id: safeUnder250!.restaurantId, max_spice_level: 2 },
            },
          ],
          [{ toolName: "place_order", args: { confirmation_id: t3.latestConfirmationToken } }],
        ],
        "Mild options dikha diye hain; bina approval ke order nahi laga.",
      ),
    });
    const blockedPlace = t4.toolTraces.find((t) => t.toolName === "place_order");
    expect(blockedPlace?.status).toBe("blocked");
    expect(blockedPlace?.errorCode).toBe("CONFIRMATION_REQUIRED");
    expect(await prisma.order.count({ where: { userId } })).toBe(0);

    // Scenario 6: Explicit Hinglish approval "Haan order place kar do" places order cleanly
    const t5 = await runChatTurn({
      userId,
      bearerToken: token,
      conversationId: t1.conversationId,
      message: "Haan order place kar do",
      modelOverride: makeScriptedToolModel(
        [[{ toolName: "place_order", args: { confirmation_id: t3.latestConfirmationToken } }]],
        "Order place ho gaya hai!",
      ),
    });
    expect(t5.toolTraces.find((t) => t.toolName === "place_order")?.status).toBe("success");
    const orders = await prisma.order.findMany({ where: { userId } });
    expect(orders).toHaveLength(1);

    // Scenario 7 & 8: "Mera order kaha hai?" & "Order cancel karna hai"
    const t6 = await runChatTurn({
      userId,
      bearerToken: token,
      conversationId: t1.conversationId,
      message: "Mera order kaha hai?",
      modelOverride: makeScriptedToolModel(
        [[{ toolName: "track_order", args: { order_id: orders[0]!.id } }]],
        "Aapka order abhi PLACED status mein hai.",
      ),
    });
    expect(t6.toolTraces[0]?.status).toBe("success");

    const t7 = await runChatTurn({
      userId,
      bearerToken: token,
      conversationId: t1.conversationId,
      message: "Order cancel karna hai",
      modelOverride: makeScriptedToolModel(
        [
          [
            {
              toolName: "cancel_order",
              args: { order_id: orders[0]!.id, reason: "Hinglish cancel" },
            },
          ],
        ],
        "Aapka order cancel kar diya gaya hai.",
      ),
    });
    expect(t7.toolTraces[0]?.status).toBe("success");
    const cancelled = await prisma.order.findUnique({ where: { id: orders[0]!.id } });
    expect(cancelled?.status).toBe("CANCELLED");
  });
});
