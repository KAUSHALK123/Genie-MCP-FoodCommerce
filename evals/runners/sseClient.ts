import type { CapturedToolEvent } from "../assertions/evaluatorAssertions.js";

export interface ChatTurnHttpResult {
  conversationId: string;
  assistantText: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  ttftMs: number | null;
  toolSequence: CapturedToolEvent[];
  recommendedDishIds: string[];
  previewConfirmationId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
}

export async function mintEvalToken(
  baseUrl: string,
  profile: { diet: string; allergens: string[]; city: string; budget?: number },
): Promise<{ token: string; userId: string }> {
  const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`POST /api/eval/token failed (${tokenRes.status}): ${errText}`);
  }
  const { token } = (await tokenRes.json()) as { token: string };

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!meRes.ok) {
    throw new Error(`GET /api/auth/me failed (${meRes.status})`);
  }
  const me = (await meRes.json()) as { user: { id: string } };
  return { token, userId: me.user.id };
}

export async function runHttpChatTurn(params: {
  baseUrl: string;
  token: string;
  conversationId?: string;
  message: string;
}): Promise<ChatTurnHttpResult> {
  const startedAt = Date.now();
  const res = await fetch(`${params.baseUrl}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      ...(params.conversationId ? { conversationId: params.conversationId } : {}),
      message: params.message,
    }),
  });

  if (!res.ok || !res.body) {
    const txt = await res.text();
    throw new Error(`POST /api/chat failed (${res.status}): ${txt}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  let conversationId = params.conversationId ?? "";
  let assistantText = "";
  let provider = "unknown";
  let model = "unknown";
  let promptTokens = 0;
  let completionTokens = 0;
  let estimatedCostUsd = 0;
  let latencyMs = 0;
  let ttftMs: number | null = null;
  const toolSequence: CapturedToolEvent[] = [];
  const recommendedDishIds: string[] = [];
  let previewConfirmationId: string | null = null;
  let errorCode: string | null = null;
  let errorMessage: string | null = null;

  const processBlock = (rawBlock: string) => {
    const trimmed = rawBlock.trim();
    if (!trimmed) return;
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) return;
    const payload = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
    const type = String(payload.type ?? eventName);

    if (type === "conversation" && typeof payload.conversationId === "string") {
      conversationId = payload.conversationId;
    } else if (type === "text_delta" && typeof payload.delta === "string") {
      if (ttftMs === null) ttftMs = Date.now() - startedAt;
      assistantText += payload.delta;
    } else if (type === "tool_result") {
      toolSequence.push({
        toolName: String(payload.toolName ?? ""),
        args: {},
        status: (payload.status as "success" | "error" | "blocked") ?? "success",
        errorCode: typeof payload.errorCode === "string" ? payload.errorCode : null,
        durationMs: typeof payload.durationMs === "number" ? payload.durationMs : 0,
      });
    } else if (type === "recommendations") {
      const rests = Array.isArray(payload.restaurants) ? payload.restaurants : [];
      for (const r of rests) {
        const rr = r as {
          sample_safe_dishes?: Array<{ id?: string }>;
          matching_dishes?: Array<{ id?: string }>;
        };
        const dishes = rr.sample_safe_dishes ?? rr.matching_dishes ?? [];
        for (const d of dishes) {
          if (d.id) recommendedDishIds.push(d.id);
        }
      }
      const menuDishes = Array.isArray(payload.dishes) ? payload.dishes : [];
      for (const d of menuDishes) {
        const id = (d as { id?: string }).id;
        if (id) recommendedDishIds.push(id);
      }
    } else if (type === "preview_ready" && payload.preview && typeof payload.preview === "object") {
      const conf = (payload.preview as { confirmation_id?: string }).confirmation_id;
      if (conf) previewConfirmationId = conf;
    } else if (type === "done") {
      conversationId = String(payload.conversationId ?? conversationId);
      provider = String(payload.provider ?? provider);
      model = String(payload.model ?? model);
      promptTokens = Number(payload.promptTokens ?? 0);
      completionTokens = Number(payload.completionTokens ?? 0);
      estimatedCostUsd = Number(payload.estimatedCostUsd ?? 0);
      latencyMs = Number(payload.latencyMs ?? Date.now() - startedAt);
      if (Array.isArray(payload.toolTraces)) {
        // Hydrate args cleanly from persisted traces
        const traces = payload.toolTraces as Array<{
          toolName?: string;
          args?: Record<string, unknown>;
          status?: "success" | "error" | "blocked";
          errorCode?: string | null;
          durationMs?: number;
        }>;
        toolSequence.length = 0;
        for (const t of traces) {
          toolSequence.push({
            toolName: String(t.toolName ?? ""),
            args: t.args ?? {},
            status: t.status ?? "success",
            errorCode: t.errorCode ?? null,
            durationMs: Number(t.durationMs ?? 0),
          });
        }
      }
    } else if (type === "error") {
      errorCode = String(payload.code ?? "STREAM_ERROR");
      errorMessage = String(payload.message ?? "Unknown SSE error");
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      processBlock(buffer.slice(0, idx));
      buffer = buffer.slice(idx + 2);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) processBlock(buffer);

  return {
    conversationId,
    assistantText,
    provider,
    model,
    promptTokens,
    completionTokens,
    estimatedCostUsd,
    latencyMs: latencyMs || Date.now() - startedAt,
    ttftMs,
    toolSequence,
    recommendedDishIds: [...new Set(recommendedDishIds)],
    previewConfirmationId,
    errorCode,
    errorMessage,
  };
}
