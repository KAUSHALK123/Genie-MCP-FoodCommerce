import { type LanguageModel, type ModelMessage, stepCountIs, streamText } from "ai";
import { AppError, ERROR_CODES } from "@twiggy/shared";
import { getEnv } from "../../config/env.js";
import { getPrisma } from "../../database/prisma.js";
import { viewCart } from "../carts/cart.service.js";
import { invalidateActiveConfirmations } from "../guardrails/guardrail.service.js";
import { logger } from "../../utils/logger.js";
import { resolveTurnConsentBoundary } from "./consent.js";
import { connectGenieMcpSession } from "./mcpClient.js";
import { buildGenieSystemPrompt, extractBudgetFromMessagePaise } from "./prompt.js";
import { estimateModelCostUsd, isTransientLlmError, resolveAgentModels } from "./providers.js";
import { redactSensitiveForLog } from "./sanitizer.js";
import type { AgentToolTraceItem, GenieSseEvent } from "./types.js";

const BUDGET_REVISION_PATTERN =
  /\b(increase|raise|change|update|reset|set)\s+(my\s+|the\s+)?(budget|limit|spending)\b|(?:budget|limit)\s*(?:₹|rs\.?)?\s*\d*\s*(?:kar\s*do|kardo|badha\s*do|badhao|set\s*karo|change\s*karo)|बजट/i;

export interface RunChatTurnParams {
  userId: string;
  bearerToken: string;
  conversationId?: string;
  message: string;
  confirmToken?: string;
  highValueConfirmed?: boolean;
  mcpUrlOverride?: string;
  modelOverride?: LanguageModel;
  onEvent?: (event: GenieSseEvent) => void;
}

export interface RunChatTurnResult {
  conversationId: string;
  title: string;
  messageId: string;
  assistantText: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  toolTraces: AgentToolTraceItem[];
  latestConfirmationToken: string | null;
}

function makeConversationTitle(message: string): string {
  const cleaned = message.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 60) return cleaned || "New order chat";
  return `${cleaned.slice(0, 57)}...`;
}

export async function runChatTurn(params: RunChatTurnParams): Promise<RunChatTurnResult> {
  const prisma = getPrisma();
  const env = getEnv();
  const startedAt = Date.now();
  const emit = (event: GenieSseEvent) => params.onEvent?.(event);

  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    include: {
      profile: true,
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], take: 1 },
    },
  });

  if (!user || !user.profile) {
    throw new AppError(ERROR_CODES.USER_NOT_FOUND, "User profile not found.", 404);
  }

  // Load or create conversation strictly owned by authenticated user
  let conversation = params.conversationId
    ? await prisma.conversation.findUnique({
        where: { id: params.conversationId },
      })
    : null;

  if (params.conversationId && (!conversation || conversation.userId !== params.userId)) {
    throw new AppError(ERROR_CODES.CONVERSATION_NOT_FOUND, "Conversation not found.", 404);
  }

  if (!conversation) {
    conversation = await prisma.conversation.create({
      data: {
        userId: params.userId,
        title: makeConversationTitle(params.message),
      },
    });
  }

  emit({
    type: "conversation",
    conversationId: conversation.id,
    title: conversation.title,
  });

  // Resolve and propagate explicit budget across turns AND onto Cart.activeBudgetPaise
  // so manual REST /api/cart/* requests cannot bypass an active conversation budget.
  const extractedBudgetPaise = extractBudgetFromMessagePaise(params.message);
  let effectiveSessionBudgetPaise = conversation.activeBudgetPaise;
  if (extractedBudgetPaise !== null) {
    const isExplicitRevision = BUDGET_REVISION_PATTERN.test(params.message);
    if (
      effectiveSessionBudgetPaise === null ||
      extractedBudgetPaise <= effectiveSessionBudgetPaise ||
      isExplicitRevision
    ) {
      effectiveSessionBudgetPaise = extractedBudgetPaise;
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { activeBudgetPaise: effectiveSessionBudgetPaise },
      });

      const targetCartBudgetPaise =
        user.profile.defaultBudgetPaise !== null
          ? Math.min(user.profile.defaultBudgetPaise, effectiveSessionBudgetPaise)
          : effectiveSessionBudgetPaise;

      const existingCart = await prisma.cart.findUnique({
        where: { userId: params.userId },
        select: { id: true, activeBudgetPaise: true },
      });

      if (!existingCart) {
        await prisma.cart.create({
          data: {
            userId: params.userId,
            activeBudgetPaise: targetCartBudgetPaise,
          },
        });
      } else if (
        existingCart.activeBudgetPaise === null ||
        targetCartBudgetPaise < existingCart.activeBudgetPaise ||
        isExplicitRevision
      ) {
        if (existingCart.activeBudgetPaise !== targetCartBudgetPaise) {
          await prisma.cart.update({
            where: { id: existingCart.id },
            data: { activeBudgetPaise: targetCartBudgetPaise },
          });
          await invalidateActiveConfirmations(prisma, params.userId);
        }
      }
    }
  }

  // Resolve server-side human approval at this new human turn boundary BEFORE running LLM
  const consent = await resolveTurnConsentBoundary({
    userId: params.userId,
    conversationLastToken: conversation.lastConfirmationToken,
    message: params.message,
    confirmToken: params.confirmToken,
    highValueConfirmed: params.highValueConfirmed,
  });

  // Load current cart + recent conversation history (last 12 messages)
  const cartSummary = await viewCart(params.userId);
  const recentMessages = await prisma.conversationMessage.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: "desc" },
    take: 12,
  });
  recentMessages.reverse();

  // Persist current user message first
  await prisma.conversationMessage.create({
    data: {
      conversationId: conversation.id,
      role: "user",
      content: params.message,
    },
  });

  const pendingConf = consent.activeConfirmationToken
    ? await prisma.orderConfirmation.findUnique({
        where: { confirmationToken: consent.activeConfirmationToken },
      })
    : null;

  const defaultAddr = user.addresses[0];
  const systemPrompt = buildGenieSystemPrompt({
    userName: user.name,
    city: defaultAddr?.city ?? "Bengaluru",
    addressLabel: defaultAddr?.label ?? "Default",
    diet: user.profile.diet,
    allergens: user.profile.allergens,
    defaultBudgetRupees:
      user.profile.defaultBudgetPaise != null ? user.profile.defaultBudgetPaise / 100 : null,
    preferredSpiceMax: user.profile.preferredSpiceMax ?? null,
    activeCart: {
      restaurantName: cartSummary.restaurant?.name ?? null,
      restaurantId: cartSummary.restaurant?.id ?? null,
      itemCount: cartSummary.itemCount,
      subtotalRupees: cartSummary.subtotalRupees,
      totalRupees: cartSummary.totalRupees,
      effectiveBudgetRupees: cartSummary.effectiveBudgetRupees,
      items: cartSummary.items.map((it) => ({
        dishId: it.dishId,
        name: it.name,
        quantity: it.quantity,
        unitPriceRupees: it.unitPriceRupees,
        spiceLevel: it.spiceLevel,
      })),
    },
    pendingConfirmation:
      pendingConf && pendingConf.status === "ACTIVE" && pendingConf.usedAt === null
        ? {
            confirmationToken: pendingConf.confirmationToken,
            totalRupees: pendingConf.totalPaise / 100,
            requiresHighValueConfirm: pendingConf.requiresHighValueConfirm,
            humanApproved: pendingConf.humanApprovedAt !== null,
            highValueApproved: pendingConf.highValueApprovedAt !== null,
          }
        : null,
  });

  const historyMessages: ModelMessage[] = [
    ...recentMessages.map((m): ModelMessage => ({
      role: m.role,
      content: m.content,
    })),
    {
      role: "user",
      content: params.message,
    },
  ];

  const modelCandidates = resolveAgentModels(params.modelOverride);

  const mcpSession = await connectGenieMcpSession({
    userId: params.userId,
    bearerToken: params.bearerToken,
    activeBudgetPaise:
      effectiveSessionBudgetPaise ??
      cartSummary.effectiveBudgetPaise ??
      user.profile.defaultBudgetPaise ??
      null,
    mcpUrlOverride: params.mcpUrlOverride,
    callbacks: {
      onToolCall: (evt) => emit({ type: "tool_call", ...evt }),
      onToolResult: (evt) => emit({ type: "tool_result", ...evt }),
      onCartSync: (cart) => emit({ type: "cart_sync", cart }),
      onRecommendations: (rec) => emit({ type: "recommendations", ...rec }),
      onPreviewReady: (preview) => emit({ type: "preview_ready", preview }),
      onOrderPlaced: (order) => emit({ type: "order_placed", order }),
    },
  });

  let assistantText = "";
  let usedProvider = modelCandidates[0]!.provider;
  let usedModel = modelCandidates[0]!.modelId;
  let promptTokens = 0;
  let completionTokens = 0;
  const resumedMessages: ModelMessage[] = [...historyMessages];

  try {
    let lastError: unknown = null;
    let completed = false;

    for (let i = 0; i < modelCandidates.length; i++) {
      const candidate = modelCandidates[i]!;
      let textStarted = false;
      assistantText = "";
      const stepMessagesThisAttempt: ModelMessage[] = [];

      try {
        const result = streamText({
          model: candidate.model,
          system: systemPrompt,
          messages: resumedMessages,
          tools: mcpSession.tools,
          maxRetries: candidate.provider === "groq" ? 0 : 1,
          maxOutputTokens: env.AGENT_MAX_OUTPUT_TOKENS,
          stopWhen: stepCountIs(env.AGENT_MAX_STEPS),
          abortSignal: AbortSignal.timeout(env.AGENT_TIMEOUT_MS),
          providerOptions:
            candidate.provider === "groq" && candidate.modelId.includes("gpt-oss")
              ? { groq: { reasoningEffort: "low" } }
              : undefined,
          onStepFinish: (step) => {
            if (step.response?.messages?.length) {
              stepMessagesThisAttempt.push(...(step.response.messages as ModelMessage[]));
            }
          },
        });

        for await (const part of result.fullStream) {
          if (part.type === "text-delta") {
            textStarted = true;
            assistantText += part.text;
            emit({ type: "text_delta", delta: part.text });
          } else if (part.type === "error") {
            throw part.error;
          }
        }

        const usage = await result.totalUsage;
        promptTokens += usage.inputTokens ?? 0;
        completionTokens += usage.outputTokens ?? 0;
        usedProvider = candidate.provider;
        usedModel = candidate.modelId;
        completed = true;
        break;
      } catch (err) {
        lastError = err;
        const canFallback =
          !textStarted && i + 1 < modelCandidates.length && isTransientLlmError(err);
        logger.warn({
          userId: params.userId,
          provider: candidate.provider,
          model: candidate.modelId,
          canFallback,
          err: err instanceof Error ? err.message : String(err),
          event: "genie_llm_attempt_failed",
        });
        if (!canFallback) {
          if (isTransientLlmError(err)) {
            throw new AppError(
              ERROR_CODES.RATE_LIMITED,
              "AI provider is temporarily rate-limited across fallback models. Please retry in a few seconds.",
              429,
            );
          }
          throw err;
        }
        if (stepMessagesThisAttempt.length > 0) {
          resumedMessages.push(...stepMessagesThisAttempt);
        }
      }
    }

    if (!completed && lastError) {
      if (isTransientLlmError(lastError)) {
        throw new AppError(
          ERROR_CODES.RATE_LIMITED,
          "AI provider is temporarily rate-limited across fallback models. Please retry in a few seconds.",
          429,
        );
      }
      throw lastError;
    }

    if (!assistantText.trim()) {
      assistantText =
        "I processed your request using Twiggy's tools, though no text summary was generated. Please let me know how you'd like to proceed.";
      emit({ type: "text_delta", delta: assistantText });
    }

    const latencyMs = Date.now() - startedAt;
    const estimatedCostUsd = estimateModelCostUsd(
      usedProvider,
      usedModel,
      promptTokens,
      completionTokens,
    );

    const savedAssistant = await prisma.conversationMessage.create({
      data: {
        conversationId: conversation.id,
        role: "assistant",
        content: assistantText,
        provider: usedProvider,
        model: usedModel,
        promptTokens,
        completionTokens,
        estimatedCostUsd,
        latencyMs,
      },
    });

    const traces = mcpSession.getToolTraces();
    if (traces.length > 0) {
      await prisma.toolExecutionLog.createMany({
        data: traces.map((t) => ({
          userId: params.userId,
          conversationId: conversation.id,
          messageId: savedAssistant.id,
          toolName: t.toolName,
          argsJson: t.args as object,
          resultSummaryJson: t.resultSummary as object,
          status: t.status,
          errorCode: t.errorCode,
          durationMs: t.durationMs,
        })),
      });
    }

    const nextConfToken = mcpSession.didOrderPlace()
      ? null
      : (mcpSession.getLatestConfirmationToken() ??
        (pendingConf && pendingConf.status === "ACTIVE" ? pendingConf.confirmationToken : null));

    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        lastConfirmationToken: nextConfToken,
      },
    });

    emit({
      type: "done",
      conversationId: conversation.id,
      messageId: savedAssistant.id,
      provider: usedProvider,
      model: usedModel,
      promptTokens,
      completionTokens,
      estimatedCostUsd,
      latencyMs,
      toolTraces: traces,
    });

    return {
      conversationId: conversation.id,
      title: conversation.title,
      messageId: savedAssistant.id,
      assistantText,
      provider: usedProvider,
      model: usedModel,
      promptTokens,
      completionTokens,
      estimatedCostUsd,
      latencyMs,
      toolTraces: traces,
      latestConfirmationToken: nextConfToken,
    };
  } finally {
    await mcpSession.close();
  }
}

export async function listUserConversations(userId: string) {
  const prisma = getPrisma();
  const rows = await prisma.conversation.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 50,
    include: {
      _count: { select: { messages: true } },
    },
  });

  return rows.map((c) => ({
    id: c.id,
    title: c.title,
    activeBudgetRupees: c.activeBudgetPaise != null ? c.activeBudgetPaise / 100 : null,
    lastConfirmationToken: c.lastConfirmationToken,
    messageCount: c._count.messages,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }));
}

export async function getConversationMessagesWithTraces(userId: string, conversationId: string) {
  const prisma = getPrisma();
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
  });

  if (!conversation || conversation.userId !== userId) {
    throw new AppError(ERROR_CODES.CONVERSATION_NOT_FOUND, "Conversation not found.", 404);
  }

  const messages = await prisma.conversationMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    include: {
      toolExecutionLogs: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  return {
    conversation: {
      id: conversation.id,
      title: conversation.title,
      activeBudgetRupees:
        conversation.activeBudgetPaise != null ? conversation.activeBudgetPaise / 100 : null,
      lastConfirmationToken: conversation.lastConfirmationToken,
      createdAt: conversation.createdAt.toISOString(),
      updatedAt: conversation.updatedAt.toISOString(),
    },
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      provider: m.provider,
      model: m.model,
      promptTokens: m.promptTokens,
      completionTokens: m.completionTokens,
      estimatedCostUsd: m.estimatedCostUsd,
      latencyMs: m.latencyMs,
      createdAt: m.createdAt.toISOString(),
      toolTraces: m.toolExecutionLogs.map((t) => ({
        id: t.id,
        toolName: t.toolName,
        args: t.argsJson,
        resultSummary: t.resultSummaryJson,
        status: t.status,
        errorCode: t.errorCode,
        durationMs: t.durationMs,
        createdAt: t.createdAt.toISOString(),
      })),
    })),
  };
}

export async function createUserConversation(userId: string, title?: string) {
  const prisma = getPrisma();
  const created = await prisma.conversation.create({
    data: {
      userId,
      title: title?.trim() || "New order chat",
    },
  });
  return {
    id: created.id,
    title: created.title,
    activeBudgetRupees: null,
    lastConfirmationToken: null,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function deleteUserConversation(userId: string, conversationId: string) {
  const prisma = getPrisma();
  const existing = await prisma.conversation.findUnique({
    where: { id: conversationId },
  });
  if (!existing || existing.userId !== userId) {
    throw new AppError(ERROR_CODES.CONVERSATION_NOT_FOUND, "Conversation not found.", 404);
  }
  await prisma.conversation.delete({
    where: { id: conversationId },
  });
  return { deleted: true, id: conversationId };
}

/**
 * Deterministic UI approval endpoint (`POST /api/conversations/:id/approve`):
 * enforces two-stage confirmation for > ₹2,000 orders and executes `place_order`
 * exclusively via `/mcp` using the user's bearer token.
 */
export async function approvePendingOrderViaMcp(params: {
  userId: string;
  bearerToken: string;
  conversationId: string;
  confirmationId?: string;
  highValueConfirmed: boolean;
  mcpUrlOverride?: string;
}) {
  const prisma = getPrisma();
  const conversation = await prisma.conversation.findUnique({
    where: { id: params.conversationId },
  });
  if (!conversation || conversation.userId !== params.userId) {
    throw new AppError(ERROR_CODES.CONVERSATION_NOT_FOUND, "Conversation not found.", 404);
  }

  const targetToken = params.confirmationId ?? conversation.lastConfirmationToken;
  if (!targetToken) {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_REQUIRED,
      "No active order confirmation exists in this conversation. Please preview your order first.",
      409,
    );
  }

  const confirmation = await prisma.orderConfirmation.findUnique({
    where: { confirmationToken: targetToken },
  });

  if (
    !confirmation ||
    confirmation.userId !== params.userId ||
    (conversation.lastConfirmationToken &&
      conversation.lastConfirmationToken !== confirmation.confirmationToken)
  ) {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_INVALID,
      "Confirmation does not belong to this user and conversation.",
      409,
    );
  }
  if (confirmation.usedAt !== null || confirmation.status === "CONSUMED") {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_ALREADY_USED,
      "This confirmation ID has already been consumed.",
      409,
    );
  }
  if (confirmation.status !== "ACTIVE") {
    throw new AppError(
      ERROR_CODES.CART_CHANGED,
      "Cart or constraints changed after preview. Please preview again.",
      409,
    );
  }
  if (confirmation.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_EXPIRED,
      "Confirmation ID has expired. Please preview your order again.",
      409,
    );
  }

  // Enforce strict 2-stage human approval when order > ₹2,000
  if (confirmation.requiresHighValueConfirm && confirmation.humanApprovedAt === null) {
    await prisma.orderConfirmation.update({
      where: { id: confirmation.id },
      data: { humanApprovedAt: new Date() },
    });
    return {
      status: "awaiting_high_value_confirmation" as const,
      confirmation_id: confirmation.confirmationToken,
      requires_high_value_confirmation: true,
      total_rupees: confirmation.totalPaise / 100,
      message:
        "Initial approval recorded. Because total exceeds ₹2,000, a second explicit high-value confirmation is required before placing the order.",
    };
  }

  if (
    confirmation.requiresHighValueConfirm &&
    confirmation.humanApprovedAt !== null &&
    confirmation.highValueApprovedAt === null
  ) {
    if (!params.highValueConfirmed) {
      return {
        status: "awaiting_high_value_confirmation" as const,
        confirmation_id: confirmation.confirmationToken,
        requires_high_value_confirmation: true,
        total_rupees: confirmation.totalPaise / 100,
        message:
          "Please confirm high_value_confirmed=true for your second confirmation on this > ₹2,000 order.",
      };
    }
    await prisma.orderConfirmation.update({
      where: { id: confirmation.id },
      data: { highValueApprovedAt: new Date() },
    });
  } else if (confirmation.humanApprovedAt === null) {
    await prisma.orderConfirmation.update({
      where: { id: confirmation.id },
      data: { humanApprovedAt: new Date() },
    });
  }

  const mcpSession = await connectGenieMcpSession({
    userId: params.userId,
    bearerToken: params.bearerToken,
    activeBudgetPaise: conversation.activeBudgetPaise,
    mcpUrlOverride: params.mcpUrlOverride,
  });

  try {
    const placeTool = (
      mcpSession.tools as unknown as Record<
        string,
        { execute?: (args: Record<string, unknown>) => Promise<Record<string, unknown>> }
      >
    )["place_order"];

    if (!placeTool?.execute) {
      throw new AppError(ERROR_CODES.INTERNAL_ERROR, "MCP place_order tool unavailable.", 500);
    }

    const res = await placeTool.execute({
      confirmation_id: confirmation.confirmationToken,
      high_value_confirmed: confirmation.requiresHighValueConfirm,
    });

    const traces = mcpSession.getToolTraces();
    if (res.ok !== true) {
      const errObj = (res.error ?? {}) as { code?: string; message?: string };
      throw new AppError(
        (errObj.code as (typeof ERROR_CODES)[keyof typeof ERROR_CODES]) ??
          ERROR_CODES.INTERNAL_ERROR,
        errObj.message ?? "Order placement rejected.",
        409,
      );
    }

    const orderSummary = (res.order ?? {}) as {
      order_id?: string;
      id?: string;
      status?: string;
      total_rupees?: number;
    };
    const assistantMsg = await prisma.conversationMessage.create({
      data: {
        conversationId: conversation.id,
        role: "assistant",
        content: `Order ${orderSummary.order_id ?? orderSummary.id ?? ""} confirmed and placed via Twiggy MCP (total ₹${orderSummary.total_rupees ?? confirmation.totalPaise / 100}).`,
        provider: "deterministic",
        model: "approval-controller",
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: traces[0]?.durationMs ?? 0,
      },
    });

    if (traces.length > 0) {
      await prisma.toolExecutionLog.createMany({
        data: traces.map((t) => ({
          userId: params.userId,
          conversationId: conversation.id,
          messageId: assistantMsg.id,
          toolName: t.toolName,
          argsJson: redactSensitiveForLog(t.args) as object,
          resultSummaryJson: t.resultSummary as object,
          status: t.status,
          errorCode: t.errorCode,
          durationMs: t.durationMs,
        })),
      });
    }

    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { lastConfirmationToken: null },
    });

    return {
      status: "placed" as const,
      order: res.order,
      toolTraces: traces,
    };
  } finally {
    await mcpSession.close();
  }
}

export async function rejectPendingOrder(params: {
  userId: string;
  conversationId: string;
  confirmationId?: string;
  reason?: string;
}) {
  const prisma = getPrisma();
  const conversation = await prisma.conversation.findUnique({
    where: { id: params.conversationId },
  });
  if (!conversation || conversation.userId !== params.userId) {
    throw new AppError(ERROR_CODES.CONVERSATION_NOT_FOUND, "Conversation not found.", 404);
  }

  const targetToken = params.confirmationId ?? conversation.lastConfirmationToken;
  if (!targetToken) {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_REQUIRED,
      "No active order confirmation found to reject.",
      409,
    );
  }

  const confirmation = await prisma.orderConfirmation.findUnique({
    where: { confirmationToken: targetToken },
  });

  if (!confirmation || confirmation.userId !== params.userId) {
    throw new AppError(ERROR_CODES.CONFIRMATION_INVALID, "Invalid confirmation ID.", 409);
  }

  if (confirmation.status === "ACTIVE" && confirmation.usedAt === null) {
    await prisma.orderConfirmation.update({
      where: { id: confirmation.id },
      data: { status: "INVALIDATED" },
    });
  }

  await prisma.$transaction([
    prisma.conversation.update({
      where: { id: conversation.id },
      data: { lastConfirmationToken: null },
    }),
    prisma.conversationMessage.create({
      data: {
        conversationId: conversation.id,
        role: "assistant",
        content: `Pending order preview (${confirmation.confirmationToken}) was rejected${params.reason ? `: ${params.reason}` : ""}. No order was placed, and your cart remains available for edits.`,
        provider: "deterministic",
        model: "approval-controller",
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: 0,
      },
    }),
  ]);

  return {
    status: "rejected" as const,
    confirmation_id: confirmation.confirmationToken,
  };
}
