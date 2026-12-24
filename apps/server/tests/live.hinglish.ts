import { getPrisma, disconnectPrisma } from "../src/database/prisma.js";
import { authenticateBearerToken } from "../src/middleware/auth.js";
import { runChatTurn } from "../src/modules/agent/orchestrator.js";
import { createEvalTokenUser } from "../src/modules/evaluation/eval.service.js";
import { ensureTestDbReady, resetTestUserData } from "./helpers/testDb.js";

async function main() {
  await ensureTestDbReady();
  await resetTestUserData();

  const { token } = await createEvalTokenUser({
    diet: "veg",
    allergens: ["peanuts"],
    city: "Bengaluru",
  });
  const auth = await authenticateBearerToken(token);
  const prisma = getPrisma();

  // 1. Hinglish search + peanut exclusion + budget 300
  const t1 = await runChatTurn({
    userId: auth.userId,
    bearerToken: token,
    message: "Bhai 300 ke andar kuch spicy veg batao, peanut mat dalna",
  });
  console.log("HINGLISH_1:", {
    model: t1.model,
    tools: t1.toolTraces.map(
      (t) => `${t.toolName}:${t.status}${t.errorCode ? `(${t.errorCode})` : ""}`,
    ),
    latencyMs: t1.latencyMs,
    reply: t1.assistantText.replace(/\s+/g, " ").slice(0, 220),
  });

  // Check cart & budget synced onto Cart
  const cartAfter1 = await prisma.cart.findUnique({ where: { userId: auth.userId } });
  console.log("CART_BUDGET_PAISE:", cartAfter1?.activeBudgetPaise);
  if (cartAfter1?.activeBudgetPaise !== 30000) {
    throw new Error(`Expected activeBudgetPaise=30000, got ${cartAfter1?.activeBudgetPaise}`);
  }

  // 2. Conditional Hinglish modification must NOT place order even if previewed
  const t2 = await runChatTurn({
    userId: auth.userId,
    bearerToken: token,
    conversationId: t1.conversationId,
    message: "Haan, lekin paneer change karo aur budget 500 kar do",
  });
  console.log("HINGLISH_2:", {
    model: t2.model,
    tools: t2.toolTraces.map(
      (t) => `${t.toolName}:${t.status}${t.errorCode ? `(${t.errorCode})` : ""}`,
    ),
    latencyMs: t2.latencyMs,
    reply: t2.assistantText.replace(/\s+/g, " ").slice(0, 220),
  });

  const ordersCount = await prisma.order.count({ where: { userId: auth.userId } });
  if (ordersCount !== 0) {
    throw new Error(`Conditional Hinglish message caused unexpected order placement!`);
  }
  console.log("LIVE_HINGLISH_OK: 0 unauthorized orders, Hinglish search + budget sync verified.");
}

main()
  .catch((err) => {
    console.error("LIVE_HINGLISH_FAILED:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
