import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getBackendBaseUrl } from "@/lib/backendUrl";

const SESSION_COOKIE_NAME = "twiggy_session";

const READ_ONLY_TOOLS = new Set([
  "search_restaurants",
  "get_menu",
  "view_cart",
  "track_order",
  "get_user_profile",
  "get_order_history",
]);

const MUTATION_TOOLS = new Set([
  "add_to_cart",
  "update_cart_item",
  "remove_from_cart",
  "clear_cart",
  "preview_order",
  "place_order",
  "cancel_order",
]);

const ALLOWED_TOOLS = new Set([...READ_ONLY_TOOLS, ...MUTATION_TOOLS]);

interface ExecuteRequestPayload {
  toolName: string;
  arguments: Record<string, unknown>;
  allowMutations: boolean;
}

function parseExecutePayload(raw: unknown): ExecuteRequestPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Request body must be a JSON object.");
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.toolName !== "string" || !obj.toolName.trim()) {
    throw new Error("toolName must be a non-empty string.");
  }
  let toolArgs: Record<string, unknown> = {};
  if (obj.arguments !== undefined) {
    if (!obj.arguments || typeof obj.arguments !== "object" || Array.isArray(obj.arguments)) {
      throw new Error("arguments must be a JSON object.");
    }
    toolArgs = obj.arguments as Record<string, unknown>;
  }
  const allowMutations =
    obj.allowMutations === undefined
      ? false
      : typeof obj.allowMutations === "boolean"
        ? obj.allowMutations
        : (() => {
            throw new Error("allowMutations must be a boolean.");
          })();

  return {
    toolName: obj.toolName.trim(),
    arguments: toolArgs,
    allowMutations,
  };
}

function parseMcpSseOrJson(raw: string, contentType: string): unknown {
  if (contentType.includes("text/event-stream") || raw.startsWith("event:")) {
    for (const line of raw.split("\n")) {
      if (line.startsWith("data: ")) {
        try {
          return JSON.parse(line.slice(6));
        } catch {
          // continue
        }
      }
    }
  }
  return JSON.parse(raw);
}

/**
 * Genuine authenticated Streamable HTTP `/mcp` tool executor for the Developer Playground.
 * Never returns tokens to browser JavaScript, defaults to read-only exploration,
 * and requires explicit `allowMutations: true` before invoking state-changing tools.
 */
export async function POST(req: NextRequest) {
  let parsedBody: ExecuteRequestPayload;
  try {
    const raw = (await req.json()) as unknown;
    parsedBody = parseExecutePayload(raw);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : "Invalid playground request payload.",
      },
      { status: 400 },
    );
  }

  const { toolName, arguments: toolArgs, allowMutations } = parsedBody;
  if (!ALLOWED_TOOLS.has(toolName)) {
    return NextResponse.json(
      { ok: false, message: `Tool '${toolName}' is not in the Twiggy MCP allowlist.` },
      { status: 400 },
    );
  }

  const isMutation = MUTATION_TOOLS.has(toolName);
  if (isMutation && !allowMutations) {
    return NextResponse.json(
      {
        ok: false,
        code: "MUTATION_GUARD_ACTIVE",
        message: `Tool '${toolName}' mutates cart/order state. Enable 'Allow mutations' to execute it deliberately.`,
      },
      { status: 403 },
    );
  }

  if (
    toolName === "place_order" &&
    (typeof toolArgs.confirmation_id !== "string" || !toolArgs.confirmation_id.trim())
  ) {
    return NextResponse.json(
      {
        ok: false,
        code: "CONFIRMATION_REQUIRED",
        message:
          "place_order requires an explicit unexpired confirmation_id returned by preview_order.",
      },
      { status: 400 },
    );
  }

  const backendUrl = getBackendBaseUrl();
  const cookieStore = await cookies();
  let bearerToken = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  let authMode: "authenticated-user" | "isolated-eval-sandbox" = "authenticated-user";

  if (!bearerToken) {
    if (isMutation) {
      return NextResponse.json(
        {
          ok: false,
          code: "AUTH_REQUIRED_FOR_MUTATION",
          message:
            "Sign in (or create an isolated demo session) before executing cart or order mutations.",
        },
        { status: 401 },
      );
    }
    const tokenRes = await fetch(`${backendUrl}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanuts"],
        city: "Bengaluru",
        budget: 500,
      }),
      cache: "no-store",
    });
    if (!tokenRes.ok) {
      return NextResponse.json(
        { ok: false, message: "Could not create isolated sandbox token for MCP read probe." },
        { status: 502 },
      );
    }
    const tokenPayload = (await tokenRes.json()) as { token: string };
    bearerToken = tokenPayload.token;
    authMode = "isolated-eval-sandbox";
  }

  const startedAt = Date.now();
  try {
    const initRes = await fetch(`${backendUrl}/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "twiggy-mcp-playground", version: "1.0.0" },
        },
      }),
      cache: "no-store",
    });

    if (!initRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          message: `MCP initialize failed with HTTP ${initRes.status}.`,
        },
        { status: initRes.status >= 400 && initRes.status < 500 ? initRes.status : 502 },
      );
    }

    const callRes = await fetch(`${backendUrl}/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: toolName,
          arguments: toolArgs,
        },
      }),
      cache: "no-store",
    });

    const rawText = await callRes.text();
    const parsed = parseMcpSseOrJson(rawText, callRes.headers.get("content-type") || "") as {
      result?: {
        isError?: boolean;
        structuredContent?: unknown;
        content?: Array<{ type: string; text?: string }>;
      };
      error?: { code?: number; message?: string };
    };

    const latencyMs = Date.now() - startedAt;

    if (parsed.error) {
      return NextResponse.json({
        ok: false,
        toolName,
        isMutation,
        authMode,
        latencyMs,
        isError: true,
        error: parsed.error,
      });
    }

    return NextResponse.json({
      ok: true,
      toolName,
      isMutation,
      authMode,
      latencyMs,
      isError: Boolean(parsed.result?.isError),
      structuredContent: parsed.result?.structuredContent ?? null,
      content: parsed.result?.content ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        toolName,
        authMode,
        latencyMs: Date.now() - startedAt,
        message: err instanceof Error ? err.message : "MCP execution error.",
      },
      { status: 502 },
    );
  }
}
