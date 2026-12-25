import type { DietType } from "./types";

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const cleanPath = path.replace(/^\/+/, "");
  const res = await fetch(`/api/backend/${cleanPath}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init?.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { message: text };
    }
  }

  if (!res.ok) {
    const errObj = (parsed.error ?? parsed) as {
      code?: string;
      message?: string;
      details?: Record<string, unknown>;
    };
    throw new ApiClientError(
      res.status,
      errObj.code ?? `HTTP_${res.status}`,
      errObj.message ?? `Request failed (${res.status})`,
      errObj.details,
    );
  }

  return parsed as T;
}

export async function demoEvalLogin<T>(payload: {
  diet: DietType;
  allergens: string[];
  city: string;
  budget?: number;
}): Promise<T> {
  const res = await fetch("/api/demo-eval-login", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    const errObj = (data.error ?? data) as { code?: string; message?: string };
    throw new ApiClientError(
      res.status,
      errObj.code ?? "EVAL_LOGIN_FAILED",
      errObj.message ?? "Demo evaluator login failed.",
    );
  }
  return data as T;
}

export interface StreamChatSseOptions {
  conversationId?: string;
  message: string;
  confirmToken?: string;
  highValueConfirmed?: boolean;
  signal?: AbortSignal;
  onEvent: (eventType: string, payload: Record<string, unknown>) => void;
}

/**
 * Streams `POST /api/backend/chat` over SSE using a chunk-boundary-safe buffer,
 * preserving incomplete blocks across network chunks without dropping or double-parsing events.
 */
export async function streamChatSse(options: StreamChatSseOptions): Promise<void> {
  const res = await fetch("/api/backend/chat", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      conversationId: options.conversationId,
      message: options.message,
      confirmToken: options.confirmToken,
      highValueConfirmed: options.highValueConfirmed,
    }),
    signal: options.signal,
    cache: "no-store",
  });

  if (!res.ok || !res.body) {
    let errCode = `HTTP_${res.status}`;
    let errMsg = `Chat request failed (${res.status}).`;
    try {
      const errData = (await res.json()) as { error?: { code?: string; message?: string } };
      if (errData.error?.code) errCode = errData.error.code;
      if (errData.error?.message) errMsg = errData.error.message;
    } catch {
      // keep default
    }
    throw new ApiClientError(res.status, errCode, errMsg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  let terminalEventSeen = false;
  const processBlock = (rawBlock: string) => {
    const trimmed = rawBlock.trim();
    if (!trimmed) return;
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    try {
      const payload = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
      const resolvedType = String(payload.type ?? eventName);
      options.onEvent(resolvedType, payload);
      if (resolvedType === "done" || resolvedType === "error") {
        terminalEventSeen = true;
      }
    } catch {
      // Ignore malformed SSE comment/keepalive chunk
    }
  };

  while (!terminalEventSeen) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex: number;
    while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
      const completeBlock = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);
      processBlock(completeBlock);
    }
  }

  if (terminalEventSeen) {
    void reader.cancel().catch(() => undefined);
    return;
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    processBlock(buffer);
  }
}
