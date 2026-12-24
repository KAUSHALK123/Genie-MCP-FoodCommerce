import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { createMCPClient, type MCPClient } from "@ai-sdk/mcp";
import type { ToolSet } from "ai";
import { ERROR_CODES } from "@twiggy/shared";
import { getEnv } from "../../config/env.js";
import { requestContextMiddleware } from "../../middleware/requestContext.js";
import { mcpRouter } from "../../mcp/transport.js";
import { logger } from "../../utils/logger.js";
import { verifyConfirmationForGeniePlacement } from "./consent.js";
import { redactSensitiveForLog, sanitizeMcpPayloadForLlm } from "./sanitizer.js";
import type { AgentToolTraceItem } from "./types.js";

let registeredLoopbackMcpUrl: string | null = null;

/**
 * Registers the active listening HTTP `/mcp` URL when `server.ts` binds its port,
 * avoiding extra ephemeral listeners in normal server runtime.
 */
export function setLoopbackMcpUrl(url: string | null): void {
  registeredLoopbackMcpUrl = url;
}

export function getLoopbackMcpUrl(): string | null {
  return registeredLoopbackMcpUrl;
}

async function startEphemeralMcpServer(): Promise<{ url: string; close: () => Promise<void> }> {
  const miniApp = express();
  miniApp.use(express.json({ limit: "100kb" }));
  miniApp.use(requestContextMiddleware);
  miniApp.use("/mcp", mcpRouter);

  const server = http.createServer(miniApp);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${addr.port}/mcp`;

  return {
    url,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

function compactResultForLlm(
  toolName: string,
  resultObj: Record<string, unknown>,
): Record<string, unknown> {
  if (resultObj.ok === false) return resultObj;

  if (toolName === "search_restaurants" && Array.isArray(resultObj.restaurants)) {
    return {
      ok: true,
      total_matches: resultObj.total_matches,
      restaurants: (resultObj.restaurants as Array<Record<string, unknown>>)
        .slice(0, 4)
        .map((r) => {
          const sampleDishes = Array.isArray(r.sample_safe_dishes)
            ? (r.sample_safe_dishes as Array<Record<string, unknown>>)
            : Array.isArray(r.matching_dishes)
              ? (r.matching_dishes as Array<Record<string, unknown>>)
              : [];
          return {
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            rating: r.rating,
            is_open: r.is_open,
            travel_minutes: r.travel_minutes,
            estimated_eta_min: r.estimated_eta_min,
            description_untrusted: String(r.description_untrusted ?? "").slice(0, 120),
            sample_safe_dishes: sampleDishes.slice(0, 3).map((d) => ({
              id: d.id,
              name: d.name,
              veg_type: d.veg_type,
              jain_friendly: d.jain_friendly,
              spice_level: d.spice_level,
              allergens: d.allergens,
              price_rupees: d.price_rupees,
              estimated_eta_minutes: d.eta_minutes ?? d.estimated_eta_minutes,
            })),
          };
        }),
    };
  }

  if (toolName === "get_menu" && Array.isArray(resultObj.dishes)) {
    const r = (resultObj.restaurant ?? {}) as Record<string, unknown>;
    return {
      ok: true,
      restaurant: {
        id: r.id,
        name: r.name,
        city: r.city,
        is_open: r.is_open,
        travel_minutes: r.travel_minutes,
        description_untrusted: String(r.description_untrusted ?? "").slice(0, 120),
      },
      total_dishes: resultObj.total_dishes,
      dishes: (resultObj.dishes as Array<Record<string, unknown>>).slice(0, 8).map((d) => ({
        id: d.id,
        name: d.name,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: d.allergens,
        price_rupees: d.price_rupees,
        estimated_eta_minutes: d.estimated_eta_minutes,
        is_safe_for_user: d.is_safe_for_user,
      })),
    };
  }

  if (resultObj.cart && typeof resultObj.cart === "object") {
    const c = resultObj.cart as Record<string, unknown>;
    const rest = (c.restaurant ?? null) as Record<string, unknown> | null;
    return {
      ok: true,
      cart: {
        version: c.version,
        restaurant: rest ? { id: rest.id, name: rest.name, is_open: rest.is_open } : null,
        items: Array.isArray(c.items)
          ? (c.items as Array<Record<string, unknown>>).map((it) => ({
              dish_id: it.dish_id,
              name: it.name,
              quantity: it.quantity,
              unit_price_rupees: it.unit_price_rupees,
              line_total_rupees: it.line_total_rupees,
              spice_level: it.spice_level,
            }))
          : [],
        subtotal_rupees: c.subtotal_rupees,
        delivery_fee_rupees: c.delivery_fee_rupees,
        total_rupees: c.total_rupees,
        estimated_eta_minutes: c.estimated_eta_minutes,
        effective_budget_rupees: c.effective_budget_rupees,
        within_budget: c.within_budget,
      },
    };
  }

  return resultObj;
}

function parseRawMcpToolResult(raw: unknown): Record<string, unknown> {
  if (raw !== null && typeof raw === "object") {
    const obj = raw as {
      isError?: boolean;
      structuredContent?: unknown;
      content?: Array<{ type?: string; text?: string }>;
    };

    if (!obj.isError && obj.structuredContent && typeof obj.structuredContent === "object") {
      return obj.structuredContent as Record<string, unknown>;
    }

    const firstText = obj.content?.find(
      (item) => item.type === "text" && typeof item.text === "string",
    )?.text;
    if (firstText) {
      try {
        const parsed = JSON.parse(firstText);
        if (parsed !== null && typeof parsed === "object") {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return {
          ok: !obj.isError,
          text: firstText,
        };
      }
    }
  }

  return {
    ok: true,
    result: raw ?? null,
  };
}

export interface GenieMcpSessionCallbacks {
  onToolCall?: (evt: {
    toolCallId: string;
    toolName: string;
    args: Record<string, unknown>;
  }) => void;
  onToolResult?: (evt: {
    toolCallId: string;
    toolName: string;
    status: "success" | "error" | "blocked";
    errorCode: string | null;
    durationMs: number;
    result: Record<string, unknown>;
  }) => void;
  onCartSync?: (cart: Record<string, unknown>) => void;
  onRecommendations?: (rec: {
    sourceTool: "search_restaurants" | "get_menu";
    restaurants?: Array<Record<string, unknown>>;
    restaurant?: Record<string, unknown>;
    dishes?: Array<Record<string, unknown>>;
  }) => void;
  onPreviewReady?: (preview: Record<string, unknown>) => void;
  onOrderPlaced?: (order: Record<string, unknown>) => void;
}

export interface GenieMcpSession {
  tools: ToolSet;
  getToolTraces: () => AgentToolTraceItem[];
  getLatestConfirmationToken: () => string | null;
  didOrderPlace: () => boolean;
  close: () => Promise<void>;
}

/**
 * Opens an authenticated Streamable HTTP MCP client session against the live `/mcp` endpoint.
 * Wraps discovered MCP tools with turn-boundary consent enforcement, circuit-breaker limits,
 * active budget propagation, payload sanitization, and redacted execution tracing.
 */
export async function connectGenieMcpSession(params: {
  userId: string;
  bearerToken: string;
  activeBudgetPaise: number | null;
  mcpUrlOverride?: string;
  callbacks?: GenieMcpSessionCallbacks;
}): Promise<GenieMcpSession> {
  const env = getEnv();
  let ephemeralCloser: (() => Promise<void>) | null = null;
  let targetUrl =
    params.mcpUrlOverride ??
    registeredLoopbackMcpUrl ??
    (env.NODE_ENV === "test" ? null : (env.MCP_SERVER_URL ?? null));

  if (!targetUrl) {
    const ephemeral = await startEphemeralMcpServer();
    targetUrl = ephemeral.url;
    ephemeralCloser = ephemeral.close;
  }

  const mcpClient: MCPClient = await createMCPClient({
    clientName: "twiggy-genie-agent",
    version: "1.0.0",
    transport: {
      type: "http",
      url: targetUrl,
      headers: {
        Authorization: `Bearer ${params.bearerToken}`,
      },
    },
  });

  const toolTraces: AgentToolTraceItem[] = [];
  const failedSignatures = new Map<string, number>();
  let latestConfirmationToken: string | null = null;
  let orderPlacedFlag = false;
  let callCounter = 0;

  try {
    const discovered = (await mcpClient.tools()) as unknown as Record<
      string,
      {
        execute?: (args: Record<string, unknown>, options?: unknown) => PromiseLike<unknown>;
      }
    >;

    for (const [toolName, toolDef] of Object.entries(discovered)) {
      const originalExecute = toolDef.execute;
      if (!originalExecute) continue;

      toolDef.execute = async (
        rawArgsInput: Record<string, unknown> = {},
        execOptions?: unknown,
      ) => {
        callCounter += 1;
        const toolCallId =
          (execOptions as { toolCallId?: string } | undefined)?.toolCallId ?? `tc_${callCounter}`;
        const args = { ...(rawArgsInput ?? {}) };
        const startedAt = Date.now();

        // Enforce bounded catalog search results for LLM context & TPM efficiency
        if (toolName === "search_restaurants") {
          args.limit = typeof args.limit === "number" ? Math.min(Math.max(1, args.limit), 5) : 4;
        } else if (toolName === "get_menu") {
          args.limit = typeof args.limit === "number" ? Math.min(Math.max(1, args.limit), 10) : 8;
        }

        // Enforce persisted ordering-session budget ceiling on cart & preview calls
        if (
          params.activeBudgetPaise !== null &&
          (toolName === "add_to_cart" ||
            toolName === "update_cart_item" ||
            toolName === "preview_order")
        ) {
          const maxRupees = params.activeBudgetPaise / 100;
          args.max_budget_rupees =
            typeof args.max_budget_rupees === "number"
              ? Math.min(args.max_budget_rupees, maxRupees)
              : maxRupees;
        }

        const sanitizedArgs = redactSensitiveForLog(args);
        params.callbacks?.onToolCall?.({
          toolCallId,
          toolName,
          args: sanitizedArgs,
        });

        const signature = `${toolName}:${JSON.stringify(args)}`;
        if ((failedSignatures.get(signature) ?? 0) >= 2) {
          const durationMs = Date.now() - startedAt;
          const blockedPayload = {
            ok: false,
            error: {
              code: ERROR_CODES.CIRCUIT_BREAKER_TRIPPED,
              message: `Tool '${toolName}' already failed twice with identical arguments. Explain the constraint to the user or choose a different dish/action.`,
            },
          };
          toolTraces.push({
            toolName,
            args: sanitizedArgs,
            status: "blocked",
            errorCode: ERROR_CODES.CIRCUIT_BREAKER_TRIPPED,
            durationMs,
            resultSummary: blockedPayload,
          });
          params.callbacks?.onToolResult?.({
            toolCallId,
            toolName,
            status: "blocked",
            errorCode: ERROR_CODES.CIRCUIT_BREAKER_TRIPPED,
            durationMs,
            result: blockedPayload,
          });
          return blockedPayload;
        }

        // Deterministic human turn-boundary gate BEFORE forwarding place_order to /mcp
        if (toolName === "place_order") {
          const confirmationId =
            typeof args.confirmation_id === "string" ? args.confirmation_id : "";
          const gate = await verifyConfirmationForGeniePlacement(params.userId, confirmationId);
          if (!gate.allowed) {
            const durationMs = Date.now() - startedAt;
            const blockedPayload = {
              ok: false,
              error: {
                code: gate.code,
                message: gate.message,
              },
            };
            toolTraces.push({
              toolName,
              args: sanitizedArgs,
              status: "blocked",
              errorCode: gate.code,
              durationMs,
              resultSummary: blockedPayload,
            });
            params.callbacks?.onToolResult?.({
              toolCallId,
              toolName,
              status: "blocked",
              errorCode: gate.code,
              durationMs,
              result: blockedPayload,
            });
            return blockedPayload;
          }
          // Authoritatively bind high_value_confirmed from DB approval timestamp, never LLM guess
          args.high_value_confirmed = gate.highValueConfirmed;
        }

        const rawResult = await originalExecute(args, execOptions);
        const durationMs = Date.now() - startedAt;
        const parsed = parseRawMcpToolResult(rawResult);
        const { sanitized, injectionDetected } = sanitizeMcpPayloadForLlm(parsed);
        const resultObj =
          sanitized !== null && typeof sanitized === "object"
            ? (sanitized as Record<string, unknown>)
            : { value: sanitized };

        if (injectionDetected) {
          logger.warn({
            userId: params.userId,
            toolName,
            event: "prompt_injection_flagged_in_tool_output",
          });
        }

        const isError =
          resultObj.ok === false || Boolean((rawResult as { isError?: boolean })?.isError);
        const errorCode =
          isError && resultObj.error && typeof resultObj.error === "object"
            ? String((resultObj.error as { code?: string }).code ?? "TOOL_ERROR")
            : isError
              ? "TOOL_ERROR"
              : null;
        const status: "success" | "error" = isError ? "error" : "success";

        if (isError) {
          failedSignatures.set(signature, (failedSignatures.get(signature) ?? 0) + 1);
        }

        const redactedResult = redactSensitiveForLog(resultObj);
        toolTraces.push({
          toolName,
          args: sanitizedArgs,
          status,
          errorCode,
          durationMs,
          resultSummary: redactedResult,
        });

        params.callbacks?.onToolResult?.({
          toolCallId,
          toolName,
          status,
          errorCode,
          durationMs,
          result: redactedResult,
        });

        if (!isError) {
          if (toolName === "search_restaurants" && Array.isArray(resultObj.restaurants)) {
            params.callbacks?.onRecommendations?.({
              sourceTool: "search_restaurants",
              restaurants: resultObj.restaurants as Array<Record<string, unknown>>,
            });
          } else if (toolName === "get_menu" && Array.isArray(resultObj.dishes)) {
            params.callbacks?.onRecommendations?.({
              sourceTool: "get_menu",
              restaurant:
                resultObj.restaurant && typeof resultObj.restaurant === "object"
                  ? (resultObj.restaurant as Record<string, unknown>)
                  : undefined,
              dishes: resultObj.dishes as Array<Record<string, unknown>>,
            });
          } else if (
            (toolName === "add_to_cart" ||
              toolName === "update_cart_item" ||
              toolName === "remove_from_cart" ||
              toolName === "clear_cart" ||
              toolName === "view_cart") &&
            resultObj.cart &&
            typeof resultObj.cart === "object"
          ) {
            params.callbacks?.onCartSync?.(resultObj.cart as Record<string, unknown>);
          } else if (
            toolName === "preview_order" &&
            typeof resultObj.confirmation_id === "string"
          ) {
            latestConfirmationToken = resultObj.confirmation_id;
            params.callbacks?.onPreviewReady?.(resultObj);
          } else if (toolName === "place_order") {
            orderPlacedFlag = true;
            latestConfirmationToken = null;
            params.callbacks?.onOrderPlaced?.(resultObj);
            params.callbacks?.onCartSync?.({
              restaurant: null,
              items: [],
              item_count: 0,
              subtotal_rupees: 0,
              delivery_fee_rupees: 0,
              total_rupees: 0,
            });
          }
        }

        return compactResultForLlm(toolName, resultObj);
      };
    }

    return {
      tools: discovered as unknown as ToolSet,
      getToolTraces: () => toolTraces,
      getLatestConfirmationToken: () => latestConfirmationToken,
      didOrderPlace: () => orderPlacedFlag,
      close: async () => {
        await mcpClient.close().catch(() => undefined);
        if (ephemeralCloser) {
          await ephemeralCloser().catch(() => undefined);
        }
      },
    };
  } catch (err) {
    await mcpClient.close().catch(() => undefined);
    if (ephemeralCloser) {
      await ephemeralCloser().catch(() => undefined);
    }
    throw err;
  }
}
