export type GenieProviderName = "google" | "groq" | "mock";

export interface AgentToolTraceItem {
  id?: string;
  toolName: string;
  args: Record<string, unknown>;
  status: "success" | "error" | "blocked";
  errorCode: string | null;
  durationMs: number;
  resultSummary: Record<string, unknown>;
}

export type GenieSseEvent =
  | { type: "conversation"; conversationId: string; title: string }
  | { type: "text_delta"; delta: string }
  | { type: "tool_call"; toolCallId: string; toolName: string; args: Record<string, unknown> }
  | {
      type: "tool_result";
      toolCallId: string;
      toolName: string;
      status: "success" | "error" | "blocked";
      errorCode: string | null;
      durationMs: number;
      result: Record<string, unknown>;
    }
  | { type: "cart_sync"; cart: Record<string, unknown> }
  | {
      type: "recommendations";
      sourceTool: "search_restaurants" | "get_menu";
      restaurants?: Array<Record<string, unknown>>;
      restaurant?: Record<string, unknown>;
      dishes?: Array<Record<string, unknown>>;
    }
  | { type: "preview_ready"; preview: Record<string, unknown> }
  | { type: "order_placed"; order: Record<string, unknown> }
  | {
      type: "done";
      conversationId: string;
      messageId: string;
      provider: string;
      model: string;
      promptTokens: number;
      completionTokens: number;
      estimatedCostUsd: number;
      latencyMs: number;
      toolTraces: AgentToolTraceItem[];
    }
  | { type: "error"; code: string; message: string };
